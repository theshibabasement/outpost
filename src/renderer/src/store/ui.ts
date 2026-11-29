import { create } from "zustand";

export type View = "connections" | "terminal" | "files" | "settings";

interface UiState {
  view: View;
  setView: (view: View) => void;
  paletteOpen: boolean;
  setPalette: (open: boolean) => void;
  /** Incrementa para pedir à tela de Conexões que abra o formulário vazio. */
  newConnectionSignal: number;
  requestNewConnection: () => void;
  tailscaleOpen: boolean;
  setTailscaleOpen: (open: boolean) => void;
  /** Caminho a abrir no painel local da tela Arquivos (ex.: \\host\C$). */
  filesLocalPath: string | null;
  openLocalPathInFiles: (path: string | null) => void;
}

export const useUi = create<UiState>((set, get) => ({
  view: "connections",
  setView: (view) => set({ view }),
  paletteOpen: false,
  setPalette: (paletteOpen) => set({ paletteOpen }),
  newConnectionSignal: 0,
  requestNewConnection: () =>
    set({ view: "connections", newConnectionSignal: get().newConnectionSignal + 1 }),
  tailscaleOpen: false,
  setTailscaleOpen: (tailscaleOpen) =>
    set(tailscaleOpen ? { tailscaleOpen, view: "connections" } : { tailscaleOpen }),
  filesLocalPath: null,
  openLocalPathInFiles: (filesLocalPath) =>
    set(filesLocalPath ? { filesLocalPath, view: "files" } : { filesLocalPath }),
}));
