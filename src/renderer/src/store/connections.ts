import { create } from "zustand";
import type { Connection, Group, SaveConnectionPayload } from "@shared/types";
import { ipc } from "@/lib/ipc";

interface ConnectionsState {
  connections: Connection[];
  groups: Group[];
  loaded: boolean;
  selectedId: string | null;
  query: string;
  activeGroupId: string | null; // null = todos; '__fav__' = favoritos

  load: () => Promise<void>;
  select: (id: string | null) => void;
  setQuery: (q: string) => void;
  setActiveGroup: (id: string | null) => void;

  save: (payload: SaveConnectionPayload) => Promise<Connection>;
  remove: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  setFavorite: (id: string, value: boolean) => Promise<void>;
  setGroup: (id: string, groupId: string | null) => Promise<void>;

  saveGroup: (name: string, id?: string) => Promise<Group>;
  removeGroup: (id: string) => Promise<void>;
  reorderGroups: (orderedIds: string[]) => Promise<void>;
}

export const useConnections = create<ConnectionsState>((set, get) => ({
  connections: [],
  groups: [],
  loaded: false,
  selectedId: null,
  query: "",
  activeGroupId: null,

  load: async () => {
    const [connections, groups] = await Promise.all([
      ipc.connections.list(),
      ipc.groups.list(),
    ]);
    set({ connections, groups, loaded: true });
  },

  select: (selectedId) => set({ selectedId }),
  setQuery: (query) => set({ query }),
  setActiveGroup: (activeGroupId) => set({ activeGroupId }),

  save: async (payload) => {
    const saved = await ipc.connections.save(payload);
    set({ connections: await ipc.connections.list(), selectedId: saved.id });
    return saved;
  },

  remove: async (id) => {
    await ipc.connections.delete(id);
    const selectedId = get().selectedId === id ? null : get().selectedId;
    set({ connections: await ipc.connections.list(), selectedId });
  },

  toggleFavorite: async (id) => {
    const c = get().connections.find((x) => x.id === id);
    if (!c) return;
    await ipc.connections.save({ connection: { ...c, favorite: !c.favorite } });
    set({ connections: await ipc.connections.list() });
  },

  setFavorite: async (id, value) => {
    const c = get().connections.find((x) => x.id === id);
    if (!c || c.favorite === value) return;
    await ipc.connections.save({ connection: { ...c, favorite: value } });
    set({ connections: await ipc.connections.list() });
  },

  setGroup: async (id, groupId) => {
    const c = get().connections.find((x) => x.id === id);
    if (!c || (c.groupId ?? null) === groupId) return;
    await ipc.connections.save({
      connection: { ...c, groupId: groupId ?? undefined },
    });
    set({ connections: await ipc.connections.list() });
  },

  saveGroup: async (name, id) => {
    const order = id
      ? (get().groups.find((g) => g.id === id)?.order ?? 0)
      : get().groups.length;
    const group = await ipc.groups.save({ id, name, order });
    set({ groups: await ipc.groups.list() });
    return group;
  },

  removeGroup: async (id) => {
    await ipc.groups.delete(id);
    const activeGroupId =
      get().activeGroupId === id ? null : get().activeGroupId;
    set({
      groups: await ipc.groups.list(),
      connections: await ipc.connections.list(),
      activeGroupId,
    });
  },

  reorderGroups: async (orderedIds) => {
    // Atualização otimista para o arraste parecer instantâneo.
    const byId = new Map(get().groups.map((g) => [g.id, g]));
    const optimistic = orderedIds
      .map((id, i) => {
        const g = byId.get(id);
        return g ? { ...g, order: i } : null;
      })
      .filter((g): g is Group => g !== null);
    set({ groups: optimistic });
    await ipc.groups.reorder(orderedIds);
    set({ groups: await ipc.groups.list() });
  },
}));
