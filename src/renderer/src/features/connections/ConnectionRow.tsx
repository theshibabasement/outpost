import type { DragEvent, MouseEvent } from "react";
import { Star, Pencil, Trash2, Plug } from "lucide-react";
import type { Connection } from "@shared/types";
import { Button, IconButton } from "@/design/Button";
import { PROTOCOL_META, relativeTime } from "./protocol";
import { DND_CONNECTION } from "./dnd";

interface Props {
  connection: Connection;
  selected: boolean;
  onSelect: (id: string) => void;
  onConnect: (c: Connection) => void;
  onEdit: (c: Connection) => void;
  onDelete: (c: Connection) => void;
  onToggleFavorite: (id: string) => void;
}

export function ConnectionRow({
  connection,
  selected,
  onSelect,
  onConnect,
  onEdit,
  onDelete,
  onToggleFavorite,
}: Props): JSX.Element {
  const meta = PROTOCOL_META[connection.protocol];
  const stop = (fn: () => void) => (e: MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  const onDragStart = (e: DragEvent): void => {
    e.dataTransfer.setData(DND_CONNECTION, connection.id);
    e.dataTransfer.effectAllowed = "move";
  };

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={() => onSelect(connection.id)}
      onDoubleClick={() => onConnect(connection)}
      className={`group flex cursor-default items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        selected
          ? "border-accent/40 bg-accent-soft/40"
          : "border-transparent bg-panel hover:bg-panel2"
      }`}
    >
      <span
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg font-mono text-[11px] font-semibold ${meta.badgeBg} ${meta.badgeText}`}
      >
        {meta.label}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[13.5px] font-medium text-fg">
            {connection.name}
          </p>
          {connection.tags.slice(0, 3).map((t) => (
            <span
              key={t}
              className="hidden rounded-md bg-elevated px-1.5 py-0.5 text-[10.5px] text-muted md:inline"
            >
              {t}
            </span>
          ))}
        </div>
        <p className="truncate font-mono text-[11.5px] text-faint">
          {connection.host}:{connection.port}
          {connection.username ? ` · ${connection.username}` : ""}
        </p>
      </div>

      <span className="hidden shrink-0 text-[11px] tabular-nums text-faint lg:block">
        {relativeTime(connection.lastConnectedAt)}
      </span>

      <button
        aria-label={connection.favorite ? "Desfavoritar" : "Favoritar"}
        onClick={stop(() => onToggleFavorite(connection.id))}
        className={`shrink-0 transition-all ${
          connection.favorite
            ? "text-accent"
            : "text-faint opacity-0 hover:text-fg group-hover:opacity-100"
        }`}
      >
        <Star size={15} fill={connection.favorite ? "currentColor" : "none"} />
      </button>

      <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <IconButton label="Editar" onClick={stop(() => onEdit(connection))}>
          <Pencil size={14} />
        </IconButton>
        <IconButton label="Excluir" onClick={stop(() => onDelete(connection))}>
          <Trash2 size={14} />
        </IconButton>
      </div>

      <Button
        size="sm"
        variant="primary"
        className={`shrink-0 transition-opacity ${
          selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
        onClick={stop(() => onConnect(connection))}
      >
        <Plug size={14} /> Conectar
      </Button>
    </div>
  );
}
