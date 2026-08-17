/// <reference types="vite/client" />

/** Injetada pelo electron.vite.config.ts a partir do package.json. */
declare const __APP_VERSION__: string;

interface Window {
  api: {
    invoke(channel: string, ...args: unknown[]): Promise<unknown>;
    on(channel: string, listener: (...args: unknown[]) => void): () => void;
  };
}
