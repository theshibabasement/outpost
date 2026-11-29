import { IPC } from "@shared/ipc-contract";
import type {
  ActiveTunnel,
  BackupResult,
  Connection,
  DetectedShell,
  HostKeyDecision,
  HostKeyPrompt,
  Identity,
  ImportSource,
  KnownHost,
  ProbeResult,
  SaveIdentityPayload,
  Snippet,
  SnippetInput,
  TailscaleStatus,
  TerminalProfile,
  TerminalProfileInput,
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

  app: {
    onOpenPalette: (cb: () => void) =>
      window.api.on(IPC.app.openPalette, () => cb()),
    onConnect: (cb: (connectionId: string) => void) =>
      window.api.on(IPC.app.connect, (id) => cb(id as string)),
    openExternal: (url: string) =>
      window.api.invoke(IPC.app.openExternal, url) as Promise<void>,
  },

  identities: {
    list: () => window.api.invoke(IPC.identities.list) as Promise<Identity[]>,
    save: (p: SaveIdentityPayload) =>
      window.api.invoke(IPC.identities.save, p) as Promise<Identity>,
    delete: (id: string) =>
      window.api.invoke(IPC.identities.delete, id) as Promise<void>,
  },

  profiles: {
    list: () =>
      window.api.invoke(IPC.profiles.list) as Promise<TerminalProfile[]>,
    save: (p: TerminalProfileInput) =>
      window.api.invoke(IPC.profiles.save, p) as Promise<TerminalProfile>,
    delete: (id: string) =>
      window.api.invoke(IPC.profiles.delete, id) as Promise<void>,
    detectShells: () =>
      window.api.invoke(IPC.profiles.detectShells) as Promise<DetectedShell[]>,
  },

  snippets: {
    list: () => window.api.invoke(IPC.snippets.list) as Promise<Snippet[]>,
    save: (s: SnippetInput) =>
      window.api.invoke(IPC.snippets.save, s) as Promise<Snippet>,
    delete: (id: string) =>
      window.api.invoke(IPC.snippets.delete, id) as Promise<void>,
  },

  hostKeys: {
    list: () => window.api.invoke(IPC.hostKeys.list) as Promise<KnownHost[]>,
    remove: (host: string, port: number) =>
      window.api.invoke(IPC.hostKeys.remove, host, port) as Promise<void>,
    respond: (requestId: string, decision: HostKeyDecision) =>
      window.api.invoke(
        IPC.hostKeys.respond,
        requestId,
        decision,
      ) as Promise<void>,
    onPrompt: (cb: (p: HostKeyPrompt) => void) =>
      window.api.on(IPC.hostKeys.prompt, (p) => cb(p as HostKeyPrompt)),
  },

  tailscale: {
    status: () =>
      window.api.invoke(IPC.tailscale.status) as Promise<TailscaleStatus>,
  },

  net: {
    probe: (ids: string[]) =>
      window.api.invoke(IPC.net.probe, ids) as Promise<ProbeResult[]>,
    wake: (id: string) => window.api.invoke(IPC.net.wake, id) as Promise<void>,
  },

  tunnels: {
    list: () => window.api.invoke(IPC.tunnels.list) as Promise<ActiveTunnel[]>,
    start: (connectionId: string, tunnelId: string) =>
      window.api.invoke(
        IPC.tunnels.start,
        connectionId,
        tunnelId,
      ) as Promise<ActiveTunnel>,
    stop: (id: string) =>
      window.api.invoke(IPC.tunnels.stop, id) as Promise<void>,
    onChanged: (cb: (list: ActiveTunnel[]) => void) =>
      window.api.on(IPC.tunnels.changed, (l) => cb(l as ActiveTunnel[])),
  },

  importers: {
    run: (source: ImportSource) =>
      window.api.invoke(IPC.importers.run, source) as Promise<ImportResult>,
  },

  backup: {
    export: (password: string) =>
      window.api.invoke(IPC.backup.export, password) as Promise<BackupResult>,
    import: (password: string) =>
      window.api.invoke(IPC.backup.import, password) as Promise<BackupResult>,
  },

  sessionLog: {
    start: (id: string, title: string) =>
      window.api.invoke(IPC.sessionLog.start, id, title) as Promise<string>,
    stop: (id: string) =>
      window.api.invoke(IPC.sessionLog.stop, id) as Promise<void>,
    openFolder: () =>
      window.api.invoke(IPC.sessionLog.openFolder) as Promise<void>,
  },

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
    openExplorer: (id: string) =>
      window.api.invoke(IPC.rdp.openExplorer, id) as Promise<string>,
    mountShare: (id: string) =>
      window.api.invoke(IPC.rdp.mountShare, id) as Promise<string>,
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
    edit: (id: string, remote: string) =>
      window.api.invoke(IPC.sftp.edit, id, remote) as Promise<void>,
    onEdited: (
      id: string,
      cb: (e: { path: string; error?: string }) => void,
    ) =>
      window.api.on(`${IPC.sftp.edited}:${id}`, (e) =>
        cb(e as { path: string; error?: string }),
      ),
    onProgress: (transferId: string, cb: (p: TransferProgress) => void) =>
      window.api.on(`${IPC.sftp.progress}:${transferId}`, (p) =>
        cb(p as TransferProgress),
      ),
  },
};
