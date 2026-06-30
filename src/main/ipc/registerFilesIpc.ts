import { ipcMain, type WebContents } from "electron";
import { IPC } from "@shared/ipc-contract";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { CredentialVault } from "../services/CredentialVault";
import type { LocalFsService } from "../services/LocalFsService";
import type { SftpService } from "../services/SftpService";

export interface FilesServices {
  store: ConnectionStore;
  vault: CredentialVault;
  fs: LocalFsService;
  sftp: SftpService;
}

interface TransferPayload {
  sessionId: string;
  remote: string;
  local: string;
  transferId: string;
}

function send(wc: WebContents, channel: string, ...args: unknown[]): void {
  if (!wc.isDestroyed()) wc.send(channel, ...args);
}

export function registerFilesIpc({
  store,
  vault,
  fs,
  sftp,
}: FilesServices): void {
  // ---- Local ----
  ipcMain.handle(IPC.fs.home, () => fs.home());
  ipcMain.handle(IPC.fs.drives, () => fs.drives());
  ipcMain.handle(IPC.fs.list, (_e, path: string) => fs.list(path));
  ipcMain.handle(IPC.fs.mkdir, (_e, path: string) => fs.mkdir(path));
  ipcMain.handle(IPC.fs.rename, (_e, from: string, to: string) =>
    fs.rename(from, to),
  );
  ipcMain.handle(IPC.fs.remove, (_e, path: string, isDir: boolean) =>
    fs.remove(path, isDir),
  );

  // ---- Remoto (SFTP) ----
  ipcMain.handle(
    IPC.sftp.open,
    async (_e, payload: { id: string; connectionId: string }) => {
      const conn = store.getConnection(payload.connectionId);
      if (!conn) throw new Error("Conexão não encontrada");
      if (conn.protocol !== "ssh")
        throw new Error("SFTP requer uma conexão SSH");

      let secret: string | undefined;
      if (
        conn.credentialRef &&
        vault.has(conn.credentialRef) &&
        !vault.isLocked()
      ) {
        try {
          secret = await vault.retrieve(conn.credentialRef);
        } catch {
          // sem segredo — a autenticação poderá falhar
        }
      }
      return sftp.open(payload.id, conn, secret);
    },
  );

  ipcMain.handle(IPC.sftp.list, (_e, id: string, path: string) =>
    sftp.list(id, path),
  );
  ipcMain.handle(IPC.sftp.mkdir, (_e, id: string, path: string) =>
    sftp.mkdir(id, path),
  );
  ipcMain.handle(IPC.sftp.rename, (_e, id: string, from: string, to: string) =>
    sftp.rename(id, from, to),
  );
  ipcMain.handle(
    IPC.sftp.remove,
    (_e, id: string, path: string, isDir: boolean) =>
      sftp.remove(id, path, isDir),
  );
  ipcMain.handle(IPC.sftp.close, (_e, id: string) => sftp.close(id));

  ipcMain.handle(IPC.sftp.download, (e, p: TransferPayload) =>
    sftp.download(p.sessionId, p.remote, p.local, (prog) =>
      send(e.sender, `${IPC.sftp.progress}:${p.transferId}`, prog),
    ),
  );
  ipcMain.handle(IPC.sftp.upload, (e, p: TransferPayload) =>
    sftp.upload(p.sessionId, p.local, p.remote, (prog) =>
      send(e.sender, `${IPC.sftp.progress}:${p.transferId}`, prog),
    ),
  );
}
