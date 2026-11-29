import { BrowserWindow, dialog, ipcMain, type WebContents } from "electron";
import { IPC } from "@shared/ipc-contract";
import type {
  PtyOpenPayload,
  PtyStatus,
  SshKeyInfo,
  SshOpenPayload,
} from "@shared/types";
import { inspectKeyFile, listSshKeys, sshDir } from "../services/sshKeys";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { SshService } from "../services/SshService";
import type { LocalPtyService } from "../services/LocalPtyService";
import type { SessionLogger } from "../services/SessionLogger";
import type { TunnelService } from "../services/TunnelService";

export interface TerminalServices {
  store: ConnectionStore;
  ssh: SshService;
  pty: LocalPtyService;
  logger: SessionLogger;
  tunnels: TunnelService;
}

const DEFAULT_SHELL = "powershell.exe";

function send(wc: WebContents, channel: string, ...args: unknown[]): void {
  if (!wc.isDestroyed()) wc.send(channel, ...args);
}

export function registerTerminalIpc({
  store,
  ssh,
  pty,
  logger,
  tunnels,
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

    const wc = e.sender;
    const id = payload.id;
    // Perfil SSH sobrepõe o diretório/comandos iniciais salvos na conexão.
    const startup = {
      cwd: payload.cwd ?? conn.ssh?.startDir,
      commands: payload.startup ?? conn.ssh?.startupCommands,
    };
    await ssh.open(
      id,
      conn,
      payload.cols,
      payload.rows,
      {
        onData: (chunk) => {
          logger.write(id, chunk);
          send(wc, `${IPC.ssh.data}:${id}`, chunk);
        },
        onClose: () => {
          logger.stop(id);
          send(wc, `${IPC.ssh.exit}:${id}`);
        },
        onError: (msg) => send(wc, `${IPC.ssh.error}:${id}`, msg),
      },
      startup,
    );
    await store.touchLastConnected(payload.connectionId);

    // Túneis marcados "abrir com o terminal". Falha de um túnel não derruba o
    // terminal: vira aviso no próprio terminal.
    for (const spec of conn.ssh?.tunnels ?? []) {
      if (!spec.autoStart) continue;
      tunnels.start(conn, spec).catch((err: Error) =>
        send(
          wc,
          `${IPC.ssh.data}:${id}`,
          `\r\n\x1b[33m[Outpost] túnel ${spec.name ?? spec.localPort}: ${err.message}\x1b[0m\r\n`,
        ),
      );
    }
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
    pty.open(
      id,
      {
        shell: payload.shell ?? DEFAULT_SHELL,
        args: payload.args,
        cwd: payload.cwd,
        env: payload.env,
        startup: payload.startup,
      },
      payload.cols,
      payload.rows,
      {
        onData: (chunk) => {
          logger.write(id, chunk);
          send(wc, `${IPC.pty.data}:${id}`, chunk);
        },
        onExit: () => {
          logger.stop(id);
          send(wc, `${IPC.pty.exit}:${id}`);
        },
      },
    );
  });

  ipcMain.handle(IPC.pty.write, (_e, id: string, data: string) =>
    pty.write(id, data),
  );
  ipcMain.handle(IPC.pty.resize, (_e, id: string, cols: number, rows: number) =>
    pty.resize(id, cols, rows),
  );
  ipcMain.handle(IPC.pty.close, (_e, id: string) => pty.close(id));
}
