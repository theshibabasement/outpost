import { create } from "zustand";
import type { Connection, FileEntry } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { toast } from "@/design/toast";

// Aviso de reenvio dos arquivos editados localmente (um por sessão SFTP).
let offEdited: (() => void) | null = null;
import { localJoin, remoteJoin } from "@/features/files/paths";

export type Side = "local" | "remote";
export type TransferDirection = "upload" | "download";

interface PaneBase {
  path: string;
  entries: FileEntry[];
  selected: string[];
  loading: boolean;
  error?: string;
  /** local apenas: exibindo a lista de drives. */
  isDrives?: boolean;
}

interface RemotePane extends PaneBase {
  sessionId: string | null;
  connectionId: string | null;
  connected: boolean;
}

export interface Transfer {
  id: string;
  name: string;
  direction: TransferDirection;
  transferred: number;
  total: number;
  status: "active" | "done" | "error";
}

interface FilesState {
  local: PaneBase;
  remote: RemotePane;
  transfers: Transfer[];

  initLocal: () => Promise<void>;
  navLocal: (path: string | null) => Promise<void>;
  refreshLocal: () => Promise<void>;

  connectRemote: (conn: Connection) => Promise<void>;
  navRemote: (path: string) => Promise<void>;
  refreshRemote: () => Promise<void>;
  disconnectRemote: () => void;

  toggleSelect: (side: Side, path: string, additive: boolean) => void;
  clearSelect: (side: Side) => void;

  mkdir: (side: Side, name: string) => Promise<void>;
  rename: (side: Side, entry: FileEntry, newName: string) => Promise<void>;
  remove: (side: Side, entries: FileEntry[]) => Promise<void>;

  transfer: (
    entries: FileEntry[],
    direction: TransferDirection,
  ) => Promise<void>;
}

function sortEntries(entries: FileEntry[]): FileEntry[] {
  return [...entries].sort((a, b) => {
    if ((a.kind === "dir") !== (b.kind === "dir"))
      return a.kind === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
  });
}

const emptyLocal: PaneBase = {
  path: "",
  entries: [],
  selected: [],
  loading: false,
};
const emptyRemote: RemotePane = {
  path: "",
  entries: [],
  selected: [],
  loading: false,
  sessionId: null,
  connectionId: null,
  connected: false,
};

export const useFiles = create<FilesState>((set, get) => ({
  local: emptyLocal,
  remote: emptyRemote,
  transfers: [],

  initLocal: async () => {
    if (get().local.path || get().local.isDrives) return;
    const home = await ipc.fs.home();
    await get().navLocal(home);
  },

  navLocal: async (path) => {
    if (path === null) {
      set({ local: { ...get().local, loading: true } });
      const drives = await ipc.fs.drives();
      const entries: FileEntry[] = drives.map((d) => ({
        name: d,
        path: d,
        kind: "dir",
        size: 0,
      }));
      set({
        local: {
          path: "",
          entries,
          selected: [],
          loading: false,
          isDrives: true,
        },
      });
      return;
    }
    set({ local: { ...get().local, loading: true, error: undefined } });
    try {
      const listing = await ipc.fs.list(path);
      set({
        local: {
          path: listing.path,
          entries: sortEntries(listing.entries),
          selected: [],
          loading: false,
          isDrives: false,
        },
      });
    } catch (err) {
      set({
        local: {
          ...get().local,
          loading: false,
          error: (err as Error).message,
        },
      });
    }
  },

  refreshLocal: async () => {
    const { path, isDrives } = get().local;
    await get().navLocal(isDrives ? null : path);
  },

  connectRemote: async (conn) => {
    const sessionId = crypto.randomUUID();
    set({
      remote: {
        ...emptyRemote,
        sessionId,
        connectionId: conn.id,
        loading: true,
      },
    });
    try {
      const { home } = await ipc.sftp.open(sessionId, conn.id);
      set({ remote: { ...get().remote, connected: true } });
      offEdited?.();
      offEdited = ipc.sftp.onEdited(sessionId, ({ path, error }) => {
        const name = path.split("/").pop() ?? path;
        if (error) toast.error(`Falha ao reenviar “${name}”: ${error}`);
        else toast.ok(`“${name}” salvo no servidor.`);
      });
      await get().navRemote(home);
    } catch (err) {
      set({
        remote: {
          ...emptyRemote,
          error: ipcMessage(err, "Falha ao conectar."),
        },
      });
    }
  },

  navRemote: async (path) => {
    const { sessionId } = get().remote;
    if (!sessionId) return;
    set({ remote: { ...get().remote, loading: true, error: undefined } });
    try {
      const listing = await ipc.sftp.list(sessionId, path);
      set({
        remote: {
          ...get().remote,
          path: listing.path,
          entries: sortEntries(listing.entries),
          selected: [],
          loading: false,
        },
      });
    } catch (err) {
      set({
        remote: {
          ...get().remote,
          loading: false,
          error: (err as Error).message,
        },
      });
    }
  },

  refreshRemote: async () => {
    await get().navRemote(get().remote.path);
  },

  disconnectRemote: () => {
    const { sessionId } = get().remote;
    if (sessionId) void ipc.sftp.close(sessionId);
    set({ remote: emptyRemote });
  },

  toggleSelect: (side, path, additive) => {
    const pane = get()[side];
    let selected: string[];
    if (additive) {
      selected = pane.selected.includes(path)
        ? pane.selected.filter((p) => p !== path)
        : [...pane.selected, path];
    } else {
      selected = [path];
    }
    set({ [side]: { ...pane, selected } } as Partial<FilesState>);
  },

  clearSelect: (side) => {
    set({ [side]: { ...get()[side], selected: [] } } as Partial<FilesState>);
  },

  mkdir: async (side, name) => {
    const pane = get()[side];
    if (side === "local") {
      await ipc.fs.mkdir(localJoin(pane.path, name));
      await get().refreshLocal();
    } else {
      const r = get().remote;
      if (!r.sessionId) return;
      await ipc.sftp.mkdir(r.sessionId, remoteJoin(pane.path, name));
      await get().refreshRemote();
    }
  },

  rename: async (side, entry, newName) => {
    const pane = get()[side];
    if (side === "local") {
      await ipc.fs.rename(entry.path, localJoin(pane.path, newName));
      await get().refreshLocal();
    } else {
      const r = get().remote;
      if (!r.sessionId) return;
      await ipc.sftp.rename(
        r.sessionId,
        entry.path,
        remoteJoin(pane.path, newName),
      );
      await get().refreshRemote();
    }
  },

  remove: async (side, entries) => {
    if (side === "local") {
      for (const e of entries) await ipc.fs.remove(e.path, e.kind === "dir");
      await get().refreshLocal();
    } else {
      const r = get().remote;
      if (!r.sessionId) return;
      for (const e of entries)
        await ipc.sftp.remove(r.sessionId, e.path, e.kind === "dir");
      await get().refreshRemote();
    }
  },

  transfer: async (entries, direction) => {
    const r = get().remote;
    if (!r.sessionId || !r.connected) return;
    // Pastas vão inteiras (recursivo no main); links ficam de fora.
    const files = entries.filter((e) => e.kind === "file" || e.kind === "dir");

    for (const entry of files) {
      const id = crypto.randomUUID();
      const transfer: Transfer = {
        id,
        name: entry.name,
        direction,
        transferred: 0,
        total: entry.size,
        status: "active",
      };
      set({ transfers: [...get().transfers, transfer] });

      const unsub = ipc.sftp.onProgress(id, (p) => {
        set({
          transfers: get().transfers.map((t) =>
            t.id === id
              ? { ...t, transferred: p.transferred, total: p.total }
              : t,
          ),
        });
      });

      try {
        if (direction === "upload") {
          await ipc.sftp.upload({
            sessionId: r.sessionId,
            transferId: id,
            local: entry.path,
            remote: remoteJoin(get().remote.path, entry.name),
          });
        } else {
          await ipc.sftp.download({
            sessionId: r.sessionId,
            transferId: id,
            remote: entry.path,
            local: localJoin(get().local.path, entry.name),
          });
        }
        set({
          transfers: get().transfers.map((t) =>
            t.id === id ? { ...t, status: "done" } : t,
          ),
        });
      } catch {
        set({
          transfers: get().transfers.map((t) =>
            t.id === id ? { ...t, status: "error" } : t,
          ),
        });
      } finally {
        unsub();
        setTimeout(() => {
          set({ transfers: get().transfers.filter((t) => t.id !== id) });
        }, 4000);
      }
    }

    if (direction === "upload") await get().refreshRemote();
    else await get().refreshLocal();
  },
}));
