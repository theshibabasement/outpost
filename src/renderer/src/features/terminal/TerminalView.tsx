import { useEffect, useState, type DragEvent } from "react";
import { Plus, X, SquareTerminal, Server, TerminalSquare } from "lucide-react";
import type { PtyStatus } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { Button } from "@/design/Button";
import { EmptyState } from "@/design/EmptyState";
import { toast } from "@/design/toast";
import { useTerminal, type TermStatus } from "@/store/terminal";
import { TerminalSession } from "./TerminalSession";

const STATUS_DOT: Record<TermStatus, string> = {
  connecting: "bg-accent animate-pulse",
  open: "bg-ok",
  closed: "bg-faint",
  error: "bg-danger",
};

export function TerminalView(): JSX.Element {
  const tabs = useTerminal((s) => s.tabs);
  const activeId = useTerminal((s) => s.activeId);
  const setActive = useTerminal((s) => s.setActive);
  const openLocal = useTerminal((s) => s.openLocal);
  const close = useTerminal((s) => s.close);
  const reorderTabs = useTerminal((s) => s.reorderTabs);

  const [pty, setPty] = useState<PtyStatus>({ available: true, reason: null });
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropEdge, setDropEdge] = useState<{
    id: string;
    after: boolean;
  } | null>(null);

  const clearDnd = (): void => {
    setDragId(null);
    setDropEdge(null);
  };

  const onTabDrop = (e: DragEvent, targetId: string): void => {
    e.preventDefault();
    const src = e.dataTransfer.getData("application/x-outpost-term-tab");
    if (src && src !== targetId) {
      const rect = e.currentTarget.getBoundingClientRect();
      const after = e.clientX - rect.left >= rect.width / 2;
      const ids = tabs.map((t) => t.id).filter((x) => x !== src);
      const idx = ids.indexOf(targetId);
      ids.splice(after ? idx + 1 : idx, 0, src);
      reorderTabs(ids);
    }
    clearDnd();
  };

  useEffect(() => {
    ipc.pty
      .status()
      .then(setPty)
      .catch(() => setPty({ available: false, reason: null }));
  }, []);

  const newLocal = (): void => {
    if (!pty.available) {
      toast.error(
        "Terminal local indisponível: rode “npm run rebuild” após instalar as Build Tools (C++).",
      );
      return;
    }
    openLocal();
  };

  return (
    <div className="flex h-full flex-col">
      {/* Barra de abas */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-border bg-panel px-2 py-1.5">
        {tabs.map((t) => {
          const isActive = t.id === activeId;
          const Icon = t.kind === "ssh" ? Server : TerminalSquare;
          const showLine = dropEdge?.id === t.id;
          return (
            <div
              key={t.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("application/x-outpost-term-tab", t.id);
                e.dataTransfer.effectAllowed = "move";
                setDragId(t.id);
              }}
              onDragEnd={clearDnd}
              onDragOver={(e) => {
                if (
                  !e.dataTransfer.types.includes(
                    "application/x-outpost-term-tab",
                  )
                )
                  return;
                if (dragId === t.id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const rect = e.currentTarget.getBoundingClientRect();
                setDropEdge({
                  id: t.id,
                  after: e.clientX - rect.left >= rect.width / 2,
                });
              }}
              onDrop={(e) => onTabDrop(e, t.id)}
              onClick={() => setActive(t.id)}
              className={`group relative flex h-8 shrink-0 cursor-default items-center gap-2 rounded-lg border px-2.5 text-[12.5px] transition-colors ${
                dragId === t.id ? "opacity-40" : ""
              } ${
                isActive
                  ? "border-border bg-elevated text-fg"
                  : "border-transparent text-muted hover:bg-elevated/60 hover:text-fg"
              }`}
            >
              {showLine ? (
                <span
                  className={`pointer-events-none absolute top-1 bottom-1 w-0.5 rounded-full bg-accent ${
                    dropEdge?.after ? "-right-0.5" : "-left-0.5"
                  }`}
                />
              ) : null}
              <span
                className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[t.status]}`}
              />
              <Icon size={13} className="shrink-0 text-faint" />
              <span className="max-w-[140px] truncate">{t.title}</span>
              <button
                aria-label="Fechar aba"
                onClick={(e) => {
                  e.stopPropagation();
                  close(t.id);
                }}
                className="ml-0.5 rounded text-faint opacity-0 transition-opacity hover:text-fg group-hover:opacity-100"
              >
                <X size={13} />
              </button>
            </div>
          );
        })}

        <button
          aria-label="Novo terminal local"
          title={
            pty.available
              ? "Novo terminal local"
              : "Terminal local requer rebuild nativo"
          }
          onClick={newLocal}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-elevated hover:text-fg ${
            pty.available ? "" : "opacity-50"
          }`}
        >
          <Plus size={16} />
        </button>
      </div>

      {/* Corpo: sessões persistem montadas; só a ativa fica visível */}
      <div className="relative min-h-0 flex-1 bg-[#16140e]">
        {tabs.length === 0 ? (
          <EmptyState
            icon={SquareTerminal}
            title="Nenhum terminal aberto"
            description={
              pty.available
                ? "Conecte a um servidor SSH pela aba Conexões, ou abra um terminal local (PowerShell)."
                : "Conecte a um servidor SSH pela aba Conexões. O terminal local requer as Build Tools (C++) e “npm run rebuild”."
            }
            action={
              <Button
                variant="secondary"
                onClick={newLocal}
                disabled={!pty.available}
              >
                <Plus size={16} /> Terminal local
              </Button>
            }
          />
        ) : (
          tabs.map((t) => (
            <div
              key={t.id}
              className={`absolute inset-0 p-2 ${
                t.id === activeId ? "z-10" : "invisible pointer-events-none"
              }`}
            >
              <TerminalSession tab={t} active={t.id === activeId} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
