import { useState, type DragEvent, type ReactNode } from "react";
import { Layers, Star, Plus, Trash2, Folder } from "lucide-react";
import { useConnections } from "@/store/connections";
import { toast } from "@/design/toast";
import { DND_CONNECTION, DND_GROUP } from "./dnd";

export const FAVORITES = "__fav__";

type ConnTarget = string | "all" | "fav";

function ItemBody({
  active,
  icon,
  label,
  count,
  onDelete,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  count: number;
  onDelete?: () => void;
}): JSX.Element {
  return (
    <>
      <span className={active ? "text-accent" : "text-faint"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {onDelete ? (
        <button
          aria-label={`Excluir grupo ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="hidden text-faint transition-colors hover:text-danger group-hover:block"
        >
          <Trash2 size={13} />
        </button>
      ) : null}
      <span className="shrink-0 tabular-nums text-[11px] text-faint group-hover:hidden">
        {count}
      </span>
    </>
  );
}

export function GroupRail(): JSX.Element {
  const connections = useConnections((s) => s.connections);
  const groups = useConnections((s) => s.groups);
  const activeGroupId = useConnections((s) => s.activeGroupId);
  const setActiveGroup = useConnections((s) => s.setActiveGroup);
  const saveGroup = useConnections((s) => s.saveGroup);
  const removeGroup = useConnections((s) => s.removeGroup);
  const reorderGroups = useConnections((s) => s.reorderGroups);
  const setGroup = useConnections((s) => s.setGroup);
  const setFavorite = useConnections((s) => s.setFavorite);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [dragGroupId, setDragGroupId] = useState<string | null>(null);
  const [dropEdge, setDropEdge] = useState<{
    id: string;
    after: boolean;
  } | null>(null);
  const [connTarget, setConnTarget] = useState<ConnTarget | null>(null);

  const total = connections.length;
  const favs = connections.filter((c) => c.favorite).length;
  const countFor = (id: string): number =>
    connections.filter((c) => c.groupId === id).length;

  const commitAdd = async (): Promise<void> => {
    const n = name.trim();
    setName("");
    setAdding(false);
    if (n) await saveGroup(n);
  };

  const isConnDrag = (e: DragEvent): boolean =>
    e.dataTransfer.types.includes(DND_CONNECTION);
  const isGroupDrag = (e: DragEvent): boolean =>
    e.dataTransfer.types.includes(DND_GROUP);
  const clearDnd = (): void => {
    setDragGroupId(null);
    setDropEdge(null);
    setConnTarget(null);
  };

  const dropConnection = async (
    e: DragEvent,
    target: ConnTarget,
  ): Promise<void> => {
    const connId = e.dataTransfer.getData(DND_CONNECTION);
    if (!connId) return;
    if (target === "all") {
      await setGroup(connId, null);
      toast.ok("Conexão removida do grupo.");
    } else if (target === "fav") {
      await setFavorite(connId, true);
      toast.ok("Conexão marcada como favorita.");
    } else {
      await setGroup(connId, target);
      toast.ok(
        `Movida para “${groups.find((g) => g.id === target)?.name ?? "grupo"}”.`,
      );
    }
  };

  // Alvos que só aceitam conexão (Todas / Favoritas).
  const specialDnd = (target: "all" | "fav") => ({
    onDragOver: (e: DragEvent) => {
      if (!isConnDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setConnTarget(target);
    },
    onDragLeave: () => setConnTarget((t) => (t === target ? null : t)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      void dropConnection(e, target);
      clearDnd();
    },
  });

  // Itens de grupo: aceitam conexão (mover) e grupo (reordenar) + são arrastáveis.
  const groupDnd = (id: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DND_GROUP, id);
      e.dataTransfer.effectAllowed = "move";
      setDragGroupId(id);
    },
    onDragEnd: clearDnd,
    onDragOver: (e: DragEvent) => {
      if (isConnDrag(e)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setConnTarget(id);
        return;
      }
      if (isGroupDrag(e) && dragGroupId !== id) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const rect = e.currentTarget.getBoundingClientRect();
        setDropEdge({ id, after: e.clientY - rect.top >= rect.height / 2 });
      }
    },
    onDragLeave: () => setConnTarget((t) => (t === id ? null : t)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (isConnDrag(e)) {
        void dropConnection(e, id);
        clearDnd();
        return;
      }
      const src = e.dataTransfer.getData(DND_GROUP);
      if (src && src !== id) {
        const rect = e.currentTarget.getBoundingClientRect();
        const after = e.clientY - rect.top >= rect.height / 2;
        const ids = groups.map((g) => g.id).filter((x) => x !== src);
        const idx = ids.indexOf(id);
        ids.splice(after ? idx + 1 : idx, 0, src);
        void reorderGroups(ids);
      }
      clearDnd();
    },
  });

  const baseItem =
    "group relative flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition-colors";

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-panel/60 p-3">
      <div className="flex flex-col gap-0.5">
        <div
          {...specialDnd("all")}
          onClick={() => setActiveGroup(null)}
          className={`${baseItem} ${
            connTarget === "all"
              ? "bg-accent-soft/50 ring-1 ring-accent/60"
              : activeGroupId === null
                ? "bg-accent-soft/50 text-fg"
                : "text-muted hover:bg-elevated hover:text-fg"
          }`}
        >
          <ItemBody
            active={activeGroupId === null}
            icon={<Layers size={15} />}
            label="Todas as conexões"
            count={total}
          />
        </div>

        <div
          {...specialDnd("fav")}
          onClick={() => setActiveGroup(FAVORITES)}
          className={`${baseItem} ${
            connTarget === "fav"
              ? "bg-accent-soft/50 ring-1 ring-accent/60"
              : activeGroupId === FAVORITES
                ? "bg-accent-soft/50 text-fg"
                : "text-muted hover:bg-elevated hover:text-fg"
          }`}
        >
          <ItemBody
            active={activeGroupId === FAVORITES}
            icon={<Star size={15} />}
            label="Favoritas"
            count={favs}
          />
        </div>
      </div>

      <div className="mb-1.5 mt-5 flex items-center justify-between px-2.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-faint">
          Grupos
        </span>
        <button
          aria-label="Novo grupo"
          onClick={() => setAdding(true)}
          className="text-faint transition-colors hover:text-fg"
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto">
        {groups.map((g) => {
          const active = activeGroupId === g.id;
          const connHover = connTarget === g.id;
          const showLine = dropEdge?.id === g.id;
          return (
            <div
              key={g.id}
              {...groupDnd(g.id)}
              onClick={() => setActiveGroup(g.id)}
              className={`${baseItem} ${dragGroupId === g.id ? "opacity-40" : ""} ${
                connHover
                  ? "bg-accent-soft/50 ring-1 ring-accent/60"
                  : active
                    ? "bg-accent-soft/50 text-fg"
                    : "text-muted hover:bg-elevated hover:text-fg"
              }`}
            >
              {showLine ? (
                <span
                  className={`pointer-events-none absolute left-2 right-2 h-0.5 rounded-full bg-accent ${
                    dropEdge?.after ? "bottom-0" : "top-0"
                  }`}
                />
              ) : null}
              <ItemBody
                active={active}
                icon={<Folder size={15} />}
                label={g.name}
                count={countFor(g.id)}
                onDelete={() => void removeGroup(g.id)}
              />
            </div>
          );
        })}

        {adding ? (
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void commitAdd()}
            onKeyDown={(e) => {
              if (e.key === "Enter") void commitAdd();
              if (e.key === "Escape") {
                setName("");
                setAdding(false);
              }
            }}
            placeholder="Nome do grupo"
            className="mt-1 h-9 rounded-lg border border-accent/50 bg-bg px-2.5 text-[12.5px] text-fg placeholder:text-faint focus:outline-none"
          />
        ) : null}

        {groups.length === 0 && !adding ? (
          <p className="px-2.5 py-2 text-[11.5px] leading-relaxed text-faint">
            Sem grupos. Use grupos para separar ambientes (produção, clientes…).
            Arraste conexões para cá depois de criá-los.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
