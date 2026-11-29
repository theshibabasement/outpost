import { create } from "zustand";
import type {
  ActiveTunnel,
  Identity,
  ProbeResult,
  Snippet,
  TailscaleStatus,
  TerminalProfile,
} from "@shared/types";
import { ipc } from "@/lib/ipc";

/**
 * Dados auxiliares compartilhados por várias telas: perfis, snippets, identidades,
 * túneis ativos, estado do Tailscale e alcance das conexões.
 */
interface LibraryState {
  profiles: TerminalProfile[];
  snippets: Snippet[];
  identities: Identity[];
  tunnels: ActiveTunnel[];
  tailscale: TailscaleStatus | null;
  reach: Record<string, ProbeResult>;
  loaded: boolean;

  load: () => Promise<void>;
  reloadProfiles: () => Promise<void>;
  reloadSnippets: () => Promise<void>;
  reloadIdentities: () => Promise<void>;
  refreshTailscale: () => Promise<TailscaleStatus>;
  probe: (ids: string[]) => Promise<void>;
  setTunnels: (t: ActiveTunnel[]) => void;
}

export const useLibrary = create<LibraryState>((set, get) => ({
  profiles: [],
  snippets: [],
  identities: [],
  tunnels: [],
  tailscale: null,
  reach: {},
  loaded: false,

  load: async () => {
    const [profiles, snippets, identities, tunnels] = await Promise.all([
      ipc.profiles.list(),
      ipc.snippets.list(),
      ipc.identities.list(),
      ipc.tunnels.list(),
    ]);
    set({ profiles, snippets, identities, tunnels, loaded: true });
  },

  reloadProfiles: async () => set({ profiles: await ipc.profiles.list() }),
  reloadSnippets: async () => set({ snippets: await ipc.snippets.list() }),
  reloadIdentities: async () =>
    set({ identities: await ipc.identities.list() }),

  refreshTailscale: async () => {
    const tailscale = await ipc.tailscale.status().catch(
      (): TailscaleStatus => ({ installed: false, running: false, peers: [] }),
    );
    set({ tailscale });
    return tailscale;
  },

  probe: async (ids) => {
    if (!ids.length) return;
    const results = await ipc.net.probe(ids).catch(() => []);
    const reach = { ...get().reach };
    for (const r of results) reach[r.id] = r;
    set({ reach });
  },

  setTunnels: (tunnels) => set({ tunnels }),
}));
