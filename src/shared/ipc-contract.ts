// Nomes canônicos dos canais IPC. Centralizar evita strings soltas e divergência
// entre main (handlers) e renderer (chamadas).

export const IPC = {
  app: {
    ping: "app:ping",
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
  vault: {
    status: "vault:status",
    setMaster: "vault:set-master",
    unlock: "vault:unlock",
    lock: "vault:lock",
  },
  rdp: {
    connect: "rdp:connect",
    import: "rdp:import",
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
    close: "sftp:close",
    // Evento de progresso usa o sufixo `:${transferId}`.
    progress: "sftp:progress",
  },
} as const;

type Leaf<T> =
  T extends Record<string, infer V> ? (V extends string ? V : Leaf<V>) : never;
export type IpcChannel = Leaf<typeof IPC>;
