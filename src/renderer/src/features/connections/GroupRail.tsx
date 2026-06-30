import { useState } from "react";
import { Layers, Star, Plus, Trash2, Folder } from "lucide-react";
import { useConnections } from "@/store/connections";

export const FAVORITES = "__fav__";

function RailItem({
  active,
  icon,
  label,
  count,
  onClick,
  onDelete,
}: {
  active: boolean;
  icon: JSX.Element;
  label: string;
  count: number;
  onClick: () => void;
  onDelete?: () => void;
}): JSX.Element {
  return (
    <div
      onClick={onClick}
      className={`group flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition-colors ${
        active
          ? "bg-accent-soft/50 text-fg"
          : "text-muted hover:bg-elevated hover:text-fg"
      }`}
    >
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
    </div>
  );
}

export function GroupRail(): JSX.Element {
  const connections = useConnections((s) => s.connections);
  const groups = useConnections((s) => s.groups);
  const activeGroupId = useConnections((s) => s.activeGroupId);
  const setActiveGroup = useConnections((s) => s.setActiveGroup);
  const saveGroup = useConnections((s) => s.saveGroup);
  const removeGroup = useConnections((s) => s.removeGroup);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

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

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-panel/60 p-3">
      <div className="flex flex-col gap-0.5">
        <RailItem
          active={activeGroupId === null}
          icon={<Layers size={15} />}
          label="Todas as conexões"
          count={total}
          onClick={() => setActiveGroup(null)}
        />
        <RailItem
          active={activeGroupId === FAVORITES}
          icon={<Star size={15} />}
          label="Favoritas"
          count={favs}
          onClick={() => setActiveGroup(FAVORITES)}
        />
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
        {groups.map((g) => (
          <RailItem
            key={g.id}
            active={activeGroupId === g.id}
            icon={<Folder size={15} />}
            label={g.name}
            count={countFor(g.id)}
            onClick={() => setActiveGroup(g.id)}
            onDelete={() => void removeGroup(g.id)}
          />
        ))}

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
          </p>
        ) : null}
      </div>
    </aside>
  );
}
