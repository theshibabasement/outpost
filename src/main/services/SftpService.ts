import type { Client, SFTPWrapper } from "ssh2";
import type {
  Connection,
  DirListing,
  FileEntry,
  FileKind,
  SftpOpenResult,
  TransferProgress,
} from "@shared/types";
import { watch, promises as fsp, type FSWatcher } from "node:fs";
import { basename, join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import type { SshConnector } from "./SshConnector";
import { remotePath } from "../util/remotePath";

interface Session {
  client: Client;
  sftp: SFTPWrapper;
  /** Arquivos abertos no editor local, vigiados para reenvio. */
  watchers: FSWatcher[];
}

interface TreeItem {
  /** Caminho relativo à raiz, com "/" como separador. */
  rel: string;
  dir: boolean;
  size: number;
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

  constructor(private readonly connector: SshConnector) {}

  async open(id: string, connection: Connection): Promise<SftpOpenResult> {
    const client = await this.connector.connect(connection);
    return new Promise<SftpOpenResult>((resolve, reject) => {
      client.sftp((err, sftp) => {
        if (err) {
          client.end();
          reject(err);
          return;
        }
        this.sessions.set(id, { client, sftp, watchers: [] });
        client.on("error", () => this.close(id));
        sftp.realpath(".", (e, home) => resolve({ home: e ? "/" : home }));
      });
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

  private stat(id: string, path: string): Promise<{ dir: boolean; size: number }> {
    const sftp = this.sftpOf(id);
    return new Promise((resolve, reject) => {
      sftp.stat(path, (err, st) =>
        err ? reject(err) : resolve({ dir: st.isDirectory(), size: st.size ?? 0 }),
      );
    });
  }

  private async remoteTree(id: string, root: string, rel = ""): Promise<TreeItem[]> {
    const { entries } = await this.list(id, rel ? remotePath.join(root, rel) : root);
    const out: TreeItem[] = [];
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.kind === "dir") {
        out.push({ rel: r, dir: true, size: 0 });
        out.push(...(await this.remoteTree(id, root, r)));
      } else if (e.kind === "file") {
        out.push({ rel: r, dir: false, size: e.size });
      }
    }
    return out;
  }

  private async localTree(root: string, rel = ""): Promise<TreeItem[]> {
    const items = await fsp.readdir(rel ? join(root, rel) : root, {
      withFileTypes: true,
    });
    const out: TreeItem[] = [];
    for (const it of items) {
      const r = rel ? `${rel}/${it.name}` : it.name;
      if (it.isDirectory()) {
        out.push({ rel: r, dir: true, size: 0 });
        out.push(...(await this.localTree(root, r)));
      } else if (it.isFile()) {
        const st = await fsp.stat(join(root, r));
        out.push({ rel: r, dir: false, size: st.size });
      }
    }
    return out;
  }

  private getFile(
    id: string,
    remote: string,
    local: string,
    step: (transferred: number) => void,
  ): Promise<void> {
    const sftp = this.sftpOf(id);
    return new Promise<void>((resolve, reject) => {
      sftp.fastGet(remote, local, { step: (t) => step(t) }, (err) =>
        err ? reject(err) : resolve(),
      );
    });
  }

  private putFile(
    id: string,
    local: string,
    remote: string,
    step: (transferred: number) => void,
  ): Promise<void> {
    const sftp = this.sftpOf(id);
    return new Promise<void>((resolve, reject) => {
      sftp.fastPut(local, remote, { step: (t) => step(t) }, (err) =>
        err ? reject(err) : resolve(),
      );
    });
  }

  private async ensureRemoteDir(id: string, path: string): Promise<void> {
    try {
      await this.mkdir(id, path);
    } catch {
      // já existe — o próximo put falha com mensagem própria se não for o caso
    }
  }

  /** Baixa arquivo ou pasta inteira (recursiva), com progresso agregado. */
  async download(
    id: string,
    remote: string,
    local: string,
    onProgress: (p: TransferProgress) => void,
  ): Promise<void> {
    const st = await this.stat(id, remote);
    if (!st.dir) {
      await this.getFile(id, remote, local, (t) =>
        onProgress({ transferred: t, total: st.size }),
      );
      return;
    }
    const tree = await this.remoteTree(id, remote);
    const total = tree.reduce((n, i) => n + i.size, 0);
    let done = 0;
    await fsp.mkdir(local, { recursive: true });
    for (const item of tree) {
      const dst = join(local, ...item.rel.split("/"));
      if (item.dir) {
        await fsp.mkdir(dst, { recursive: true });
        continue;
      }
      await this.getFile(id, remotePath.join(remote, item.rel), dst, (t) =>
        onProgress({ transferred: done + t, total }),
      );
      done += item.size;
      onProgress({ transferred: done, total });
    }
  }

  /** Envia arquivo ou pasta inteira (recursiva), com progresso agregado. */
  async upload(
    id: string,
    local: string,
    remote: string,
    onProgress: (p: TransferProgress) => void,
  ): Promise<void> {
    const st = await fsp.stat(local);
    if (!st.isDirectory()) {
      await this.putFile(id, local, remote, (t) =>
        onProgress({ transferred: t, total: st.size }),
      );
      return;
    }
    const tree = await this.localTree(local);
    const total = tree.reduce((n, i) => n + i.size, 0);
    let done = 0;
    await this.ensureRemoteDir(id, remote);
    for (const item of tree) {
      const dst = remotePath.join(remote, item.rel);
      if (item.dir) {
        await this.ensureRemoteDir(id, dst);
        continue;
      }
      await this.putFile(id, join(local, ...item.rel.split("/")), dst, (t) =>
        onProgress({ transferred: done + t, total }),
      );
      done += item.size;
      onProgress({ transferred: done, total });
    }
  }

  /**
   * Baixa o arquivo para uma pasta temporária e vigia: cada vez que o editor
   * local salva, o arquivo volta para o servidor. Devolve o caminho local.
   */
  async edit(
    id: string,
    remote: string,
    tempRoot: string,
    onUploaded: (remote: string, error?: string) => void,
  ): Promise<string> {
    const session = this.sessions.get(id);
    if (!session) throw new Error("Sessão SFTP não encontrada");
    const dir = join(tempRoot, "edit", randomUUID());
    await fsp.mkdir(dir, { recursive: true });
    const local = join(dir, basename(remote));
    await this.getFile(id, remote, local, () => undefined);

    let timer: NodeJS.Timeout | undefined;
    let lastMtime = (await fsp.stat(local)).mtimeMs;
    // Vigia a pasta (não o arquivo): editores que salvam por "escreve temp +
    // renomeia" trocariam o inode e um watch no arquivo pararia de disparar.
    const w = watch(dirname(local), () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void (async () => {
          try {
            const m = (await fsp.stat(local)).mtimeMs;
            if (m === lastMtime) return;
            lastMtime = m;
            await this.putFile(id, local, remote, () => undefined);
            onUploaded(remote);
          } catch (err) {
            onUploaded(remote, (err as Error).message);
          }
        })();
      }, 400);
    });
    session.watchers.push(w);
    return local;
  }

  close(id: string): void {
    const s = this.sessions.get(id);
    if (!s) return;
    this.sessions.delete(id);
    for (const w of s.watchers) w.close();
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
