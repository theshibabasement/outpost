import { create } from "zustand";
import type { Connection, TerminalProfile } from "@shared/types";

export type TermKind = "ssh" | "local";
export type TermStatus = "connecting" | "open" | "closed" | "error";

/** O que abrir num terminal local (vem de um perfil ou do shell padrão). */
export interface LocalSpawn {
  shell?: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  startup?: string[];
}

export interface TermTab {
  id: string;
  kind: TermKind;
  title: string;
  connectionId?: string;
  status: TermStatus;
  error?: string;
  /** Terminal local: shell/args/cwd/env/comandos. */
  spawn?: LocalSpawn;
  /** SSH: sobrepõe diretório e comandos iniciais da conexão. */
  sshStart?: { cwd?: string; startup?: string[] };
  color?: string;
  profileId?: string;
  /** Caminho do .log quando a gravação está ligada. */
  logPath?: string;
  /** Tentativas de reconexão automática seguidas (zera ao abrir). */
  retries?: number;
}

interface TerminalState {
  tabs: TermTab[];
  activeId: string | null;
  /** Digitação na aba ativa vai para todas as abas abertas. */
  broadcast: boolean;
  openSsh: (conn: Connection, opts?: Partial<TermTab>) => string;
  openLocal: (spawn?: LocalSpawn, opts?: Partial<TermTab>) => string;
  openProfile: (profile: TerminalProfile, conn?: Connection) => string | null;
  setStatus: (id: string, status: TermStatus, error?: string) => void;
  patch: (id: string, patch: Partial<TermTab>) => void;
  /** Recria a sessão no mesmo lugar (novo id = nova conexão). */
  restart: (id: string, retries?: number) => void;
  setActive: (id: string) => void;
  close: (id: string) => void;
  reorderTabs: (orderedIds: string[]) => void;
  setBroadcast: (on: boolean) => void;
}

let localCount = 0;

function shellLabel(shell?: string): string {
  if (!shell) return "Terminal";
  const base = shell.split(/[\\/]/).pop() ?? shell;
  return base.replace(/\.exe$/i, "");
}

export const useTerminal = create<TerminalState>((set, get) => ({
  tabs: [],
  activeId: null,
  broadcast: false,

  openSsh: (conn, opts) => {
    const id = crypto.randomUUID();
    const tab: TermTab = {
      id,
      kind: "ssh",
      title: conn.name,
      connectionId: conn.id,
      status: "connecting",
      ...opts,
    };
    set({ tabs: [...get().tabs, tab], activeId: id });
    return id;
  },

  openLocal: (spawn, opts) => {
    const id = crypto.randomUUID();
    localCount += 1;
    const tab: TermTab = {
      id,
      kind: "local",
      title: spawn?.shell ? shellLabel(spawn.shell) : `Terminal ${localCount}`,
      status: "connecting",
      spawn,
      ...opts,
    };
    set({ tabs: [...get().tabs, tab], activeId: id });
    return id;
  },

  openProfile: (profile, conn) => {
    const common = {
      title: profile.name,
      color: profile.color,
      profileId: profile.id,
    };
    if (profile.kind === "ssh") {
      if (!conn) return null;
      return get().openSsh(conn, {
        ...common,
        sshStart: { cwd: profile.cwd, startup: profile.startup },
      });
    }
    return get().openLocal(
      {
        shell: profile.shell,
        args: profile.args,
        cwd: profile.cwd,
        env: profile.env,
        startup: profile.startup,
      },
      common,
    );
  },

  setStatus: (id, status, error) =>
    set({
      tabs: get().tabs.map((t) =>
        t.id === id
          ? { ...t, status, error, retries: status === "open" ? 0 : t.retries }
          : t,
      ),
    }),

  patch: (id, patch) =>
    set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) }),

  restart: (id, retries) => {
    const newId = crypto.randomUUID();
    set({
      tabs: get().tabs.map((t) =>
        t.id === id
          ? {
              ...t,
              id: newId,
              status: "connecting",
              error: undefined,
              logPath: undefined,
              retries: retries ?? 0,
            }
          : t,
      ),
      activeId: get().activeId === id ? newId : get().activeId,
    });
  },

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
    set({ tabs: next, activeId, broadcast: next.length > 1 && get().broadcast });
  },

  setBroadcast: (broadcast) => set({ broadcast }),
}));

/** Envia texto para uma aba aberta (local ou SSH). */
export async function writeToTab(
  tab: TermTab,
  data: string,
  ipc: {
    ssh: { write: (id: string, d: string) => Promise<void> };
    pty: { write: (id: string, d: string) => Promise<void> };
  },
): Promise<void> {
  if (tab.status !== "open") return;
  if (tab.kind === "ssh") await ipc.ssh.write(tab.id, data);
  else await ipc.pty.write(tab.id, data);
}
