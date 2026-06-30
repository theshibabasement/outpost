// Nomes canônicos dos canais IPC. Centralizar evita strings soltas e divergência
// entre main (handlers) e renderer (chamadas).

export const IPC = {
  app: {
    ping: "app:ping",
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
} as const;

type Leaf<T> =
  T extends Record<string, infer V> ? (V extends string ? V : Leaf<V>) : never;
export type IpcChannel = Leaf<typeof IPC>;
