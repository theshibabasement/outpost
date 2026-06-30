import { useEffect, useState } from "react";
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

  const [pty, setPty] = useState<PtyStatus>({ available: true, reason: null });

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
          return (
            <div
              key={t.id}
              onClick={() => setActive(t.id)}
              className={`group flex h-8 shrink-0 cursor-default items-center gap-2 rounded-lg border px-2.5 text-[12.5px] transition-colors ${
                isActive
                  ? "border-border bg-elevated text-fg"
                  : "border-transparent text-muted hover:bg-elevated/60 hover:text-fg"
              }`}
            >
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
              className={`absolute inset-0 p-2 ${t.id === activeId ? "" : "hidden"}`}
            >
              <TerminalSession tab={t} active={t.id === activeId} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
