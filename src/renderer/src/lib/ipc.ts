import { IPC } from "@shared/ipc-contract";

// Fachada tipada sobre window.api. O renderer chama estes helpers, nunca strings cruas.
export const ipc = {
  ping: () => window.api.invoke(IPC.app.ping) as Promise<string>,
  window: {
    minimize: () => window.api.invoke(IPC.window.minimize),
    toggleMaximize: () =>
      window.api.invoke(IPC.window.toggleMaximize) as Promise<boolean>,
    close: () => window.api.invoke(IPC.window.close),
  },
};
