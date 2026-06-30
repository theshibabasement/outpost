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
} as const;

export type IpcChannel =
  | (typeof IPC.app)[keyof typeof IPC.app]
  | (typeof IPC.window)[keyof typeof IPC.window];
