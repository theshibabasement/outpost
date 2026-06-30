import { IPC } from "@shared/ipc-contract";
import type {
  Connection,
  Group,
  GroupInput,
  ImportResult,
  PtyOpenPayload,
  PtyStatus,
  SaveConnectionPayload,
  SshOpenPayload,
  VaultStatus,
} from "@shared/types";

// Fachada tipada sobre window.api. O renderer chama estes helpers, nunca strings cruas.
// Segredos nunca são lidos pelo renderer — o cofre só expõe status/unlock/setMaster.
export const ipc = {
  ping: () => window.api.invoke(IPC.app.ping) as Promise<string>,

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
};
