import { app, BrowserWindow, clipboard, ipcMain, shell } from "electron";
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
import { connectionsPath, vaultPath } from "./util/paths";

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

async function bootstrap(): Promise<void> {
  const store = new ConnectionStore(connectionsPath());
  const vault = new CredentialVault(vaultPath(), new SafeStorageEncryptor());
  const rdp = new RdpLauncher();
  const ssh = new SshService();
  const pty = new LocalPtyService();
  const localFs = new LocalFsService();
  const sftp = new SftpService();
  await Promise.all([store.load(), vault.load()]);

  registerWindowIpc();
  registerDataIpc({ store, vault, rdp });
  registerTerminalIpc({ store, vault, ssh, pty });
  registerFilesIpc({ store, vault, fs: localFs, sftp });

  app.on("before-quit", () => {
    ssh.closeAll();
    pty.closeAll();
    sftp.closeAll();
  });

  const win = createWindow();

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
