import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  shell,
  Tray,
} from "electron";
import { join } from "node:path";
import { autoUpdater } from "electron-updater";
import { IPC } from "@shared/ipc-contract";
import { ConnectionStore } from "./services/ConnectionStore";
import { CredentialVault } from "./services/CredentialVault";
import { SafeStorageEncryptor } from "./services/SafeStorageEncryptor";
import { RdpLauncher } from "./services/RdpLauncher";
import { SshService } from "./services/SshService";
import { LocalPtyService } from "./services/LocalPtyService";
import { LocalFsService } from "./services/LocalFsService";
import { SftpService } from "./services/SftpService";
import { registerDataIpc } from "./ipc/registerIpc";
import { registerTerminalIpc } from "./ipc/registerTerminalIpc";
import { registerFilesIpc } from "./ipc/registerFilesIpc";
import { HostKeyPrompter, registerExtrasIpc } from "./ipc/registerExtrasIpc";
import { HostKeyStore } from "./services/knownHosts";
import { SshConnector } from "./services/SshConnector";
import { TunnelService } from "./services/TunnelService";
import { SessionLogger } from "./services/SessionLogger";
import {
  connectionsPath,
  knownHostsPath,
  sessionLogsDir,
  vaultPath,
} from "./util/paths";

/** Atalho global: traz o Outpost para frente com a paleta de comandos aberta. */
const PALETTE_SHORTCUT = "CommandOrControl+Alt+O";
/** Cofre com senha-mestra bloqueia após este tempo sem uso do computador. */
const VAULT_IDLE_LOCK_SECONDS = 15 * 60;

// Referência no escopo do módulo: sem ela o GC recolhe o ícone da bandeja.
let tray: Tray | null = null;

const RENDERER_URL = process.env["ELECTRON_RENDERER_URL"];

function iconPath(): string {
  // Empacotado: assets vão para resources/ (extraResources). Dev: raiz do projeto.
  return app.isPackaged
    ? join(process.resourcesPath, "assets", "brand", "icon.png")
    : join(app.getAppPath(), "assets", "brand", "icon.png");
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    show: false,
    frame: false,
    titleBarStyle: "hidden",
    backgroundColor: "#0b0d12",
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.on("ready-to-show", () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  if (RENDERER_URL) {
    void win.loadURL(RENDERER_URL);
  } else {
    void win.loadFile(join(__dirname, "../renderer/index.html"));
  }

  return win;
}

function registerWindowIpc(): void {
  ipcMain.handle(IPC.app.ping, () => "pong");

  ipcMain.handle(IPC.clipboard.read, () => clipboard.readText());

  ipcMain.handle(IPC.clipboard.write, (_e, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle(IPC.window.minimize, (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize();
  });

  ipcMain.handle(IPC.window.toggleMaximize, (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w) return false;
    if (w.isMaximized()) {
      w.unmaximize();
      return false;
    }
    w.maximize();
    return true;
  });

  ipcMain.handle(IPC.window.close, (e) => {
    BrowserWindow.fromWebContents(e.sender)?.close();
  });
}

function showWindow(): BrowserWindow | undefined {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return undefined;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  return win;
}

function buildTrayMenu(store: ConnectionStore): Menu {
  const favorites = store.listConnections().filter((c) => c.favorite);
  return Menu.buildFromTemplate([
    { label: "Abrir Outpost", click: () => showWindow() },
    {
      label: "Paleta de comandos",
      accelerator: PALETTE_SHORTCUT,
      click: () => showWindow()?.webContents.send(IPC.app.openPalette),
    },
    { type: "separator" },
    ...(favorites.length
      ? favorites.slice(0, 15).map((c) => ({
          label: `${c.protocol.toUpperCase()} · ${c.name}`,
          click: () => showWindow()?.webContents.send(IPC.app.connect, c.id),
        }))
      : [{ label: "Sem favoritas", enabled: false }]),
    { type: "separator" },
    { label: "Sair", role: "quit" as const },
  ]);
}

async function bootstrap(): Promise<void> {
  const store = new ConnectionStore(connectionsPath());
  const vault = new CredentialVault(vaultPath(), new SafeStorageEncryptor());
  const hostKeys = new HostKeyStore(knownHostsPath());
  await Promise.all([store.load(), vault.load(), hostKeys.load()]);

  const prompter = new HostKeyPrompter();
  const connector = new SshConnector({
    store,
    vault,
    hostKeys,
    askHostKey: prompter.ask,
  });
  const rdp = new RdpLauncher();
  const ssh = new SshService(connector);
  const pty = new LocalPtyService();
  const localFs = new LocalFsService();
  const sftp = new SftpService(connector);
  const logger = new SessionLogger(sessionLogsDir());
  const tunnels = new TunnelService(connector, (list) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.webContents.isDestroyed()) w.webContents.send(IPC.tunnels.changed, list);
    }
  });

  registerWindowIpc();
  registerDataIpc({ store, vault, rdp, tunnels });
  registerTerminalIpc({ store, ssh, pty, logger, tunnels });
  registerFilesIpc({ store, fs: localFs, sftp });
  registerExtrasIpc({ store, vault, hostKeys, prompter, tunnels, logger });

  app.on("before-quit", () => {
    ssh.closeAll();
    pty.closeAll();
    sftp.closeAll();
    tunnels.stopAll();
    logger.stopAll();
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());

  // Bloqueio automático do cofre (só faz sentido com senha-mestra: sem ela o
  // DPAPI já está preso à sessão do Windows).
  const autoLock = (): void => {
    if (vault.hasMaster() && !vault.isLocked()) vault.lock();
  };
  powerMonitor.on("lock-screen", autoLock);
  powerMonitor.on("suspend", autoLock);
  setInterval(() => {
    if (powerMonitor.getSystemIdleTime() >= VAULT_IDLE_LOCK_SECONDS) autoLock();
  }, 60_000).unref();

  const win = createWindow();

  globalShortcut.register(PALETTE_SHORTCUT, () => {
    showWindow()?.webContents.send(IPC.app.openPalette);
  });

  // Bandeja: acesso rápido às favoritas. O menu é refeito ao abrir, então reflete
  // favoritas criadas depois.
  try {
    const icon = nativeImage.createFromPath(iconPath()).resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setToolTip("Outpost");
    tray.setContextMenu(buildTrayMenu(store));
    tray.on("click", () => showWindow());
    tray.on("right-click", () => tray?.popUpContextMenu(buildTrayMenu(store)));
  } catch {
    // sem área de notificação (ex.: alguns ambientes Linux) — segue sem bandeja
  }

  // Atualização automática pelas Releases do GitHub. Só na build empacotada —
  // em dev não existe latest.yml. Baixa em segundo plano, instala ao sair e
  // avisa pela notificação do SO; falha de rede é silenciosa de propósito.
  if (app.isPackaged) {
    void autoUpdater.checkForUpdatesAndNotify().catch(() => {
      // sem rede ou sem release publicada
    });
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on("second-instance", () => {
    if (win.isMinimized()) win.restore();
    win.focus();
  });
}


const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  void app.whenReady().then(() => {
    app.setAppUserModelId("com.outpost.app");
    return bootstrap();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
