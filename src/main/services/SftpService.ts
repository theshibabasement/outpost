import { Client, type SFTPWrapper } from "ssh2";
import type {
  Connection,
  DirListing,
  FileEntry,
  FileKind,
  SftpOpenResult,
  TransferProgress,
} from "@shared/types";
import { buildSshConfig } from "./sshConfig";
import { remotePath } from "../util/remotePath";

interface Session {
  client: Client;
  sftp: SFTPWrapper;
}

function callbackToPromise(
  fn: (cb: (err: Error | null | undefined) => void) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    fn((err) => (err ? reject(err) : resolve()));
  });
}

/**
 * Sessões SFTP (ssh2). Cada sessão abre sua própria conexão ssh2 + canal SFTP, mantida em
 * mapa por id. Operações de arquivo remoto e transferências com progresso.
 */
export class SftpService {
  private sessions = new Map<string, Session>();

  open(
    id: string,
    connection: Connection,
    secret: string | undefined,
  ): Promise<SftpOpenResult> {
    return new Promise<SftpOpenResult>((resolve, reject) => {
      const client = new Client();
      let ready = false;

      client.on("ready", () => {
        client.sftp((err, sftp) => {
          if (err) {
            client.end();
            reject(err);
            return;
          }
          ready = true;
          this.sessions.set(id, { client, sftp });
          sftp.realpath(".", (e, home) => resolve({ home: e ? "/" : home }));
        });
      });

      client.on("keyboard-interactive", (_n, _i, _l, _p, finish) =>
        finish(secret ? [secret] : []),
      );
      client.on("error", (err: Error) => {
        if (!ready) reject(err);
      });

      try {
        client.connect(buildSshConfig(connection, secret));
      } catch (err) {
        reject(err as Error);
      }
    });
  }

  private sftpOf(id: string): SFTPWrapper {
    const s = this.sessions.get(id);
    if (!s) throw new Error("Sessão SFTP não encontrada");
    return s.sftp;
  }

  list(id: string, path: string): Promise<DirListing> {
    const sftp = this.sftpOf(id);
    return new Promise<DirListing>((resolve, reject) => {
      sftp.readdir(path, (err, list) => {
        if (err) {
          reject(err);
          return;
        }
        const entries: FileEntry[] = list.map((item) => {
          const attrs = item.attrs;
          const kind: FileKind = attrs.isDirectory()
            ? "dir"
            : attrs.isSymbolicLink()
              ? "link"
              : "file";
          return {
            name: item.filename,
            path: remotePath.join(path, item.filename),
            kind,
            size: attrs.size ?? 0,
            modified: attrs.mtime
              ? new Date(attrs.mtime * 1000).toISOString()
              : undefined,
          };
        });
        resolve({ path, entries });
      });
    });
  }

  mkdir(id: string, path: string): Promise<void> {
    return callbackToPromise((cb) => this.sftpOf(id).mkdir(path, cb));
  }

  rename(id: string, from: string, to: string): Promise<void> {
    return callbackToPromise((cb) => this.sftpOf(id).rename(from, to, cb));
  }

  async remove(id: string, path: string, isDir: boolean): Promise<void> {
    const sftp = this.sftpOf(id);
    if (!isDir) {
      await callbackToPromise((cb) => sftp.unlink(path, cb));
      return;
    }
    const { entries } = await this.list(id, path);
    for (const e of entries) {
      await this.remove(id, e.path, e.kind === "dir");
    }
    await callbackToPromise((cb) => sftp.rmdir(path, cb));
  }

  download(
    id: string,
    remote: string,
    local: string,
    onProgress: (p: TransferProgress) => void,
  ): Promise<void> {
    const sftp = this.sftpOf(id);
    return new Promise<void>((resolve, reject) => {
      sftp.fastGet(
        remote,
        local,
        {
          step: (transferred, _chunk, total) =>
            onProgress({ transferred, total }),
        },
        (err) => (err ? reject(err) : resolve()),
      );
    });
  }

  upload(
    id: string,
    local: string,
    remote: string,
    onProgress: (p: TransferProgress) => void,
  ): Promise<void> {
    const sftp = this.sftpOf(id);
    return new Promise<void>((resolve, reject) => {
      sftp.fastPut(
        local,
        remote,
        {
          step: (transferred, _chunk, total) =>
            onProgress({ transferred, total }),
        },
        (err) => (err ? reject(err) : resolve()),
      );
    });
  }

  close(id: string): void {
    const s = this.sessions.get(id);
    if (!s) return;
    this.sessions.delete(id);
    try {
      s.sftp.end();
      s.client.end();
    } catch {
      // já encerrada
    }
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id);
  }
}
