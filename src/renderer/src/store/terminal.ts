import { create } from "zustand";
import type { Connection } from "@shared/types";

export type TermKind = "ssh" | "local";
export type TermStatus = "connecting" | "open" | "closed" | "error";

export interface TermTab {
  id: string;
  kind: TermKind;
  title: string;
  connectionId?: string;
  status: TermStatus;
  error?: string;
}

interface TerminalState {
  tabs: TermTab[];
  activeId: string | null;
  openSsh: (conn: Connection) => string;
  openLocal: () => string;
  setStatus: (id: string, status: TermStatus, error?: string) => void;
  setActive: (id: string) => void;
  close: (id: string) => void;
  reorderTabs: (orderedIds: string[]) => void;
}

let localCount = 0;

export const useTerminal = create<TerminalState>((set, get) => ({
  tabs: [],
  activeId: null,

  openSsh: (conn) => {
    const id = crypto.randomUUID();
    const tab: TermTab = {
      id,
      kind: "ssh",
      title: conn.name,
      connectionId: conn.id,
      status: "connecting",
    };
    set({ tabs: [...get().tabs, tab], activeId: id });
    return id;
  },

  openLocal: () => {
    const id = crypto.randomUUID();
    localCount += 1;
    const tab: TermTab = {
      id,
      kind: "local",
      title: `Terminal ${localCount}`,
      status: "connecting",
    };
    set({ tabs: [...get().tabs, tab], activeId: id });
    return id;
  },

  setStatus: (id, status, error) =>
    set({
      tabs: get().tabs.map((t) => (t.id === id ? { ...t, status, error } : t)),
    }),

  setActive: (id) => set({ activeId: id }),

  reorderTabs: (orderedIds) => {
    const byId = new Map(get().tabs.map((t) => [t.id, t]));
    const next = orderedIds
      .map((id) => byId.get(id))
      .filter((t): t is TermTab => t !== undefined);
    set({ tabs: next });
  },

  close: (id) => {
    const tabs = get().tabs;
    const idx = tabs.findIndex((t) => t.id === id);
    const next = tabs.filter((t) => t.id !== id);
    let activeId = get().activeId;
    if (activeId === id) {
      activeId = next.length ? next[Math.max(0, idx - 1)].id : null;
    }
    set({ tabs: next, activeId });
  },
}));
