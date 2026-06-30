import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

const api = {
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> =>
    ipcRenderer.invoke(channel, ...args),
  on: (
    channel: string,
    listener: (...args: unknown[]) => void,
  ): (() => void) => {
    const sub = (_e: IpcRendererEvent, ...a: unknown[]): void => listener(...a);
    ipcRenderer.on(channel, sub);
    return () => {
      ipcRenderer.removeListener(channel, sub);
    };
  },
};

contextBridge.exposeInMainWorld("api", api);

export type Api = typeof api;
