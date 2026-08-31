import { BrowserWindow, dialog, ipcMain, type WebContents } from "electron";
import { IPC } from "@shared/ipc-contract";
import type {
  PtyOpenPayload,
  PtyStatus,
  SshKeyInfo,
  SshOpenPayload,
} from "@shared/types";
import {
  inspectKeyFile,
  listSshKeys,
  passphraseRef,
  sshDir,
} from "../services/sshKeys";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { CredentialVault } from "../services/CredentialVault";
import type { SshService } from "../services/SshService";
import type { LocalPtyService } from "../services/LocalPtyService";

export interface TerminalServices {
  store: ConnectionStore;
  vault: CredentialVault;
  ssh: SshService;
  pty: LocalPtyService;
}

const DEFAULT_SHELL = "powershell.exe";

function send(wc: WebContents, channel: string, ...args: unknown[]): void {
  if (!wc.isDestroyed()) wc.send(channel, ...args);
}

export function registerTerminalIpc({
  store,
  vault,
  ssh,
  pty,
}: TerminalServices): void {
  // ---- Chaves privadas ----
  // Só metadados atravessam o IPC: o conteúdo da chave é lido no main, na hora
  // de guardar no cofre.
  ipcMain.handle(IPC.ssh.listKeys, (): Promise<SshKeyInfo[]> => listSshKeys());

  ipcMain.handle(IPC.ssh.pickKey, async (e): Promise<SshKeyInfo | null> => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const result = await dialog.showOpenDialog(win!, {
      title: "Selecionar chave privada",
      defaultPath: sshDir(),
      properties: ["openFile", "showHiddenFiles"],
      filters: [{ name: "Todos os arquivos", extensions: ["*"] }],
    });
    const path = result.canceled ? undefined : result.filePaths[0];
    if (!path) return null;

    const info = await inspectKeyFile(path);
    if (!info) throw new Error("Arquivo não é uma chave privada suportada.");
    return info;
  });

  // ---- SSH ----
  ipcMain.handle(IPC.ssh.open, async (e, payload: SshOpenPayload) => {
    const conn = store.getConnection(payload.connectionId);
    if (!conn) throw new Error("Conexão não encontrada");
    if (conn.protocol !== "ssh") throw new Error("Conexão não é SSH");

    let secret: string | undefined;
    let passphrase: string | undefined;
    if (
      conn.credentialRef &&
      vault.has(conn.credentialRef) &&
      !vault.isLocked()
    ) {
      try {
        secret = await vault.retrieve(conn.credentialRef);
        const pRef = passphraseRef(conn.credentialRef);
        if (vault.has(pRef)) passphrase = await vault.retrieve(pRef);
      } catch {
        // sem segredo acessível — ssh2 tentará e poderá falhar a autenticação
      }
    }

    const wc = e.sender;
    const id = payload.id;
    await ssh.open(id, conn, { secret, passphrase }, payload.cols, payload.rows, {
      onData: (chunk) => send(wc, `${IPC.ssh.data}:${id}`, chunk),
      onClose: () => send(wc, `${IPC.ssh.exit}:${id}`),
      onError: (msg) => send(wc, `${IPC.ssh.error}:${id}`, msg),
    });
    await store.touchLastConnected(payload.connectionId);
  });

  ipcMain.handle(IPC.ssh.write, (_e, id: string, data: string) =>
    ssh.write(id, data),
  );
  ipcMain.handle(IPC.ssh.resize, (_e, id: string, cols: number, rows: number) =>
    ssh.resize(id, cols, rows),
  );
  ipcMain.handle(IPC.ssh.close, (_e, id: string) => ssh.close(id));

  // ---- Terminal local (PTY) ----
  ipcMain.handle(IPC.pty.status, (): PtyStatus => ({
    available: pty.available,
    reason: pty.unavailableReason,
  }));

  ipcMain.handle(IPC.pty.open, (e, payload: PtyOpenPayload) => {
    const wc = e.sender;
    const id = payload.id;
    pty.open(id, payload.shell ?? DEFAULT_SHELL, payload.cols, payload.rows, {
      onData: (chunk) => send(wc, `${IPC.pty.data}:${id}`, chunk),
      onExit: () => send(wc, `${IPC.pty.exit}:${id}`),
    });
  });

  ipcMain.handle(IPC.pty.write, (_e, id: string, data: string) =>
    pty.write(id, data),
  );
  ipcMain.handle(IPC.pty.resize, (_e, id: string, cols: number, rows: number) =>
    pty.resize(id, cols, rows),
  );
  ipcMain.handle(IPC.pty.close, (_e, id: string) => pty.close(id));
}
