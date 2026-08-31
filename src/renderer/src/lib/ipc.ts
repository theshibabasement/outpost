import { IPC } from "@shared/ipc-contract";
import type {
  Connection,
  DirListing,
  Group,
  GroupInput,
  ImportResult,
  PtyOpenPayload,
  PtyStatus,
  SaveConnectionPayload,
  SftpOpenResult,
  SshKeyInfo,
  SshOpenPayload,
  TransferProgress,
  VaultStatus,
} from "@shared/types";

interface TransferRequest {
  sessionId: string;
  remote: string;
  local: string;
  transferId: string;
}

// Fachada tipada sobre window.api. O renderer chama estes helpers, nunca strings cruas.
// Segredos nunca são lidos pelo renderer — o cofre só expõe status/unlock/setMaster.
export const ipc = {
  ping: () => window.api.invoke(IPC.app.ping) as Promise<string>,

  clipboard: {
    read: () => window.api.invoke(IPC.clipboard.read) as Promise<string>,
    write: (text: string) =>
      window.api.invoke(IPC.clipboard.write, text) as Promise<void>,
  },

  window: {
    minimize: () => window.api.invoke(IPC.window.minimize),
    toggleMaximize: () =>
      window.api.invoke(IPC.window.toggleMaximize) as Promise<boolean>,
    close: () => window.api.invoke(IPC.window.close),
  },

  connections: {
    list: () =>
      window.api.invoke(IPC.connections.list) as Promise<Connection[]>,
    get: (id: string) =>
      window.api.invoke(IPC.connections.get, id) as Promise<Connection | null>,
    save: (payload: SaveConnectionPayload) =>
      window.api.invoke(IPC.connections.save, payload) as Promise<Connection>,
    delete: (id: string) =>
      window.api.invoke(IPC.connections.delete, id) as Promise<void>,
  },

  groups: {
    list: () => window.api.invoke(IPC.groups.list) as Promise<Group[]>,
    save: (g: GroupInput) =>
      window.api.invoke(IPC.groups.save, g) as Promise<Group>,
    delete: (id: string) =>
      window.api.invoke(IPC.groups.delete, id) as Promise<void>,
    reorder: (orderedIds: string[]) =>
      window.api.invoke(IPC.groups.reorder, orderedIds) as Promise<void>,
  },

  vault: {
    status: () => window.api.invoke(IPC.vault.status) as Promise<VaultStatus>,
    setMaster: (password: string) =>
      window.api.invoke(IPC.vault.setMaster, password) as Promise<void>,
    unlock: (password: string) =>
      window.api.invoke(IPC.vault.unlock, password) as Promise<void>,
    lock: () => window.api.invoke(IPC.vault.lock) as Promise<void>,
  },

  rdp: {
    connect: (id: string) =>
      window.api.invoke(IPC.rdp.connect, id) as Promise<void>,
    import: () => window.api.invoke(IPC.rdp.import) as Promise<ImportResult>,
  },

  ssh: {
    listKeys: () =>
      window.api.invoke(IPC.ssh.listKeys) as Promise<SshKeyInfo[]>,
    /** Abre o seletor de arquivos do SO; null quando o usuário cancela. */
    pickKey: () =>
      window.api.invoke(IPC.ssh.pickKey) as Promise<SshKeyInfo | null>,
    open: (p: SshOpenPayload) =>
      window.api.invoke(IPC.ssh.open, p) as Promise<void>,
    write: (id: string, data: string) =>
      window.api.invoke(IPC.ssh.write, id, data) as Promise<void>,
    resize: (id: string, cols: number, rows: number) =>
      window.api.invoke(IPC.ssh.resize, id, cols, rows) as Promise<void>,
    close: (id: string) =>
      window.api.invoke(IPC.ssh.close, id) as Promise<void>,
    onData: (id: string, cb: (chunk: string) => void) =>
      window.api.on(`${IPC.ssh.data}:${id}`, (chunk) => cb(chunk as string)),
    onExit: (id: string, cb: () => void) =>
      window.api.on(`${IPC.ssh.exit}:${id}`, () => cb()),
    onError: (id: string, cb: (message: string) => void) =>
      window.api.on(`${IPC.ssh.error}:${id}`, (m) => cb(m as string)),
  },

  pty: {
    status: () => window.api.invoke(IPC.pty.status) as Promise<PtyStatus>,
    open: (p: PtyOpenPayload) =>
      window.api.invoke(IPC.pty.open, p) as Promise<void>,
    write: (id: string, data: string) =>
      window.api.invoke(IPC.pty.write, id, data) as Promise<void>,
    resize: (id: string, cols: number, rows: number) =>
      window.api.invoke(IPC.pty.resize, id, cols, rows) as Promise<void>,
    close: (id: string) =>
      window.api.invoke(IPC.pty.close, id) as Promise<void>,
    onData: (id: string, cb: (chunk: string) => void) =>
      window.api.on(`${IPC.pty.data}:${id}`, (chunk) => cb(chunk as string)),
    onExit: (id: string, cb: () => void) =>
      window.api.on(`${IPC.pty.exit}:${id}`, () => cb()),
  },

  fs: {
    home: () => window.api.invoke(IPC.fs.home) as Promise<string>,
    drives: () => window.api.invoke(IPC.fs.drives) as Promise<string[]>,
    list: (path: string) =>
      window.api.invoke(IPC.fs.list, path) as Promise<DirListing>,
    mkdir: (path: string) =>
      window.api.invoke(IPC.fs.mkdir, path) as Promise<void>,
    rename: (from: string, to: string) =>
      window.api.invoke(IPC.fs.rename, from, to) as Promise<void>,
    remove: (path: string, isDir: boolean) =>
      window.api.invoke(IPC.fs.remove, path, isDir) as Promise<void>,
  },

  sftp: {
    open: (id: string, connectionId: string) =>
      window.api.invoke(IPC.sftp.open, {
        id,
        connectionId,
      }) as Promise<SftpOpenResult>,
    list: (id: string, path: string) =>
      window.api.invoke(IPC.sftp.list, id, path) as Promise<DirListing>,
    mkdir: (id: string, path: string) =>
      window.api.invoke(IPC.sftp.mkdir, id, path) as Promise<void>,
    rename: (id: string, from: string, to: string) =>
      window.api.invoke(IPC.sftp.rename, id, from, to) as Promise<void>,
    remove: (id: string, path: string, isDir: boolean) =>
      window.api.invoke(IPC.sftp.remove, id, path, isDir) as Promise<void>,
    close: (id: string) =>
      window.api.invoke(IPC.sftp.close, id) as Promise<void>,
    upload: (req: TransferRequest) =>
      window.api.invoke(IPC.sftp.upload, req) as Promise<void>,
    download: (req: TransferRequest) =>
      window.api.invoke(IPC.sftp.download, req) as Promise<void>,
    onProgress: (transferId: string, cb: (p: TransferProgress) => void) =>
      window.api.on(`${IPC.sftp.progress}:${transferId}`, (p) =>
        cb(p as TransferProgress),
      ),
  },
};
