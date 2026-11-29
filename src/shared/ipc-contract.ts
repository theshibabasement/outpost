// Nomes canônicos dos canais IPC. Centralizar evita strings soltas e divergência
// entre main (handlers) e renderer (chamadas).

export const IPC = {
  app: {
    ping: "app:ping",
    // main -> renderer: atalho global / bandeja pedem a paleta de comandos.
    openPalette: "app:open-palette",
    // main -> renderer: bandeja pediu para conectar a uma conexão.
    connect: "app:connect",
    openExternal: "app:open-external",
  },
  clipboard: {
    read: "clipboard:read",
    write: "clipboard:write",
  },
  window: {
    minimize: "window:minimize",
    toggleMaximize: "window:toggle-maximize",
    close: "window:close",
  },
  connections: {
    list: "connections:list",
    get: "connections:get",
    save: "connections:save",
    delete: "connections:delete",
  },
  groups: {
    list: "groups:list",
    save: "groups:save",
    delete: "groups:delete",
    reorder: "groups:reorder",
  },
  identities: {
    list: "identities:list",
    save: "identities:save",
    delete: "identities:delete",
  },
  profiles: {
    list: "profiles:list",
    save: "profiles:save",
    delete: "profiles:delete",
    detectShells: "profiles:detect-shells",
  },
  snippets: {
    list: "snippets:list",
    save: "snippets:save",
    delete: "snippets:delete",
  },
  hostKeys: {
    list: "host-keys:list",
    remove: "host-keys:remove",
    // main -> renderer: pedido de confirmação; renderer responde por `respond`.
    prompt: "host-keys:prompt",
    respond: "host-keys:respond",
  },
  tailscale: {
    status: "tailscale:status",
  },
  net: {
    probe: "net:probe",
    wake: "net:wake",
  },
  tunnels: {
    list: "tunnels:list",
    start: "tunnels:start",
    stop: "tunnels:stop",
    // main -> renderer: lista de túneis ativos mudou.
    changed: "tunnels:changed",
  },
  importers: {
    run: "importers:run",
  },
  backup: {
    export: "backup:export",
    import: "backup:import",
  },
  sessionLog: {
    start: "session-log:start",
    stop: "session-log:stop",
    openFolder: "session-log:open-folder",
  },
  vault: {
    status: "vault:status",
    setMaster: "vault:set-master",
    unlock: "vault:unlock",
    lock: "vault:lock",
  },
  rdp: {
    connect: "rdp:connect",
    import: "rdp:import",
    openExplorer: "rdp:open-explorer",
    /** Autentica o SMB do host e devolve o caminho UNC (para o painel Arquivos). */
    mountShare: "rdp:mount-share",
  },
  // Canais de evento (main -> renderer) usam o sufixo `:${sessionId}`.
  ssh: {
    listKeys: "ssh:list-keys",
    pickKey: "ssh:pick-key",
    open: "ssh:open",
    write: "ssh:write",
    resize: "ssh:resize",
    close: "ssh:close",
    data: "ssh:data",
    exit: "ssh:exit",
    error: "ssh:error",
  },
  pty: {
    status: "pty:status",
    open: "pty:open",
    write: "pty:write",
    resize: "pty:resize",
    close: "pty:close",
    data: "pty:data",
    exit: "pty:exit",
  },
  fs: {
    home: "fs:home",
    drives: "fs:drives",
    list: "fs:list",
    mkdir: "fs:mkdir",
    rename: "fs:rename",
    remove: "fs:remove",
  },
  sftp: {
    open: "sftp:open",
    list: "sftp:list",
    mkdir: "sftp:mkdir",
    rename: "sftp:rename",
    remove: "sftp:remove",
    upload: "sftp:upload",
    download: "sftp:download",
    /** Baixa para um temporário, abre no editor padrão e reenvia a cada save. */
    edit: "sftp:edit",
    // main -> renderer: arquivo editado foi reenviado (sufixo `:${sessionId}`).
    edited: "sftp:edited",
    close: "sftp:close",
    // Evento de progresso usa o sufixo `:${transferId}`.
    progress: "sftp:progress",
  },
} as const;

type Leaf<T> =
  T extends Record<string, infer V> ? (V extends string ? V : Leaf<V>) : never;
export type IpcChannel = Leaf<typeof IPC>;
