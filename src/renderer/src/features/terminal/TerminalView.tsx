import { useEffect, useState, type DragEvent } from "react";
import {
  Plus,
  X,
  SquareTerminal,
  Server,
  TerminalSquare,
  ChevronDown,
  Radio,
  Braces,
  Circle,
} from "lucide-react";
import type { PtyStatus, TerminalProfile } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { Button } from "@/design/Button";
import { EmptyState } from "@/design/EmptyState";
import { toast } from "@/design/toast";
import { useTerminal, type TermStatus } from "@/store/terminal";
import { useLibrary } from "@/store/library";
import { useConnections } from "@/store/connections";
import { useUi } from "@/store/ui";
import { TerminalSession } from "./TerminalSession";
import { SnippetsDrawer } from "./SnippetsDrawer";

/** Abre um perfil, resolvendo a conexão quando é SSH. */
export function openProfile(p: TerminalProfile): boolean {
  const conn = p.connectionId
    ? useConnections.getState().connections.find((c) => c.id === p.connectionId)
    : undefined;
  if (p.kind === "ssh" && !conn) {
    toast.error(`A conexão do perfil “${p.name}” não existe mais.`);
    return false;
  }
  useTerminal.getState().openProfile(p, conn);
  useUi.getState().setView("terminal");
  return true;
}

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
  const broadcast = useTerminal((s) => s.broadcast);
  const setBroadcast = useTerminal((s) => s.setBroadcast);
  const profiles = useLibrary((s) => s.profiles);
  // Âncora do menu de perfis (posição fixa: a barra de abas rola e cortaria um
  // menu absoluto).
  const [newMenu, setNewMenu] = useState<DOMRect | null>(null);
  const [snippetsOpen, setSnippetsOpen] = useState(false);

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

  const ptyMissing = (): boolean => {
    if (pty.available) return false;
    toast.error(
      "Terminal local indisponível: rode “npm run rebuild” após instalar as Build Tools (C++).",
    );
    return true;
  };

  // "+" abre o perfil padrão; sem perfil padrão, o shell padrão (PowerShell).
  const newLocal = (): void => {
    const def = profiles.find((p) => p.isDefault);
    if (def) {
      if (def.kind === "local" && ptyMissing()) return;
      openProfile(def);
      return;
    }
    if (ptyMissing()) return;
    openLocal();
  };

  const launch = (p: TerminalProfile): void => {
    setNewMenu(null);
    if (p.kind === "local" && ptyMissing()) return;
    openProfile(p);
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
              {t.color ? (
                <span
                  className="absolute inset-x-2 -bottom-[7px] h-[2px] rounded-full"
                  style={{ background: t.color }}
                />
              ) : null}
              <span
                className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[t.status]}`}
              />
              <Icon size={13} className="shrink-0 text-faint" />
              <span className="max-w-[140px] truncate">{t.title}</span>
              {t.logPath ? (
                <Circle
                  size={8}
                  className="shrink-0 fill-danger text-danger"
                  aria-label="Gravando"
                />
              ) : null}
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

        <div className="relative flex shrink-0 items-center">
          <button
            aria-label="Novo terminal"
            title={
              pty.available
                ? "Novo terminal (perfil padrão)"
                : "Terminal local requer rebuild nativo"
            }
            onClick={newLocal}
            className="grid h-8 w-8 place-items-center rounded-l-lg text-muted transition-colors hover:bg-elevated hover:text-fg"
          >
            <Plus size={16} />
          </button>
          <button
            aria-label="Escolher perfil"
            title="Abrir um perfil"
            onClick={(e) =>
              setNewMenu(newMenu ? null : e.currentTarget.getBoundingClientRect())
            }
            className="grid h-8 w-5 place-items-center rounded-r-lg text-faint transition-colors hover:bg-elevated hover:text-fg"
          >
            <ChevronDown size={13} />
          </button>
          {newMenu ? (
            <ProfileMenu
              anchor={newMenu}
              profiles={profiles}
              onPick={launch}
              onDefault={() => {
                setNewMenu(null);
                if (!ptyMissing()) openLocal();
              }}
              onManage={() => {
                setNewMenu(null);
                useUi.getState().setView("settings");
              }}
              onClose={() => setNewMenu(null)}
            />
          ) : null}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1 pl-2">
          <button
            onClick={() => setSnippetsOpen(true)}
            title="Snippets"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] text-muted transition-colors hover:bg-elevated hover:text-fg"
          >
            <Braces size={14} /> Snippets
          </button>
          <button
            onClick={() => setBroadcast(!broadcast)}
            disabled={tabs.length < 2}
            aria-pressed={broadcast}
            title="Digitar em todas as abas abertas ao mesmo tempo"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] transition-colors disabled:opacity-40 ${
              broadcast
                ? "bg-danger/15 text-danger"
                : "text-muted hover:bg-elevated hover:text-fg"
            }`}
          >
            <Radio size={14} /> {broadcast ? "Broadcast ligado" : "Broadcast"}
          </button>
        </div>
      </div>

      {broadcast ? (
        <div className="border-b border-danger/30 bg-danger/10 px-3 py-1 text-[11.5px] text-danger">
          Broadcast ligado: o que você digitar vai para {tabs.length} abas.
        </div>
      ) : null}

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
      <SnippetsDrawer open={snippetsOpen} onClose={() => setSnippetsOpen(false)} />
    </div>
  );
}

function ProfileMenu({
  anchor,
  profiles,
  onPick,
  onDefault,
  onManage,
  onClose,
}: {
  anchor: DOMRect;
  profiles: TerminalProfile[];
  onPick: (p: TerminalProfile) => void;
  onDefault: () => void;
  onManage: () => void;
  onClose: () => void;
}): JSX.Element {
  const local = profiles.filter((p) => p.kind === "local");
  const ssh = profiles.filter((p) => p.kind === "ssh");
  return (
    <>
      <div className="fixed inset-0 z-30" onPointerDown={onClose} />
      <div
        role="menu"
        style={{ left: Math.max(8, anchor.left - 40), top: anchor.bottom + 4 }}
        className="rise fixed z-40 w-64 rounded-xl border border-border bg-panel p-1 shadow-panel"
      >
        <MenuRow label="PowerShell (padrão do sistema)" onClick={onDefault} />
        {local.length ? <MenuHeader>Perfis locais</MenuHeader> : null}
        {local.map((p) => (
          <MenuRow key={p.id} profile={p} label={p.name} onClick={() => onPick(p)} />
        ))}
        {ssh.length ? <MenuHeader>Perfis SSH</MenuHeader> : null}
        {ssh.map((p) => (
          <MenuRow key={p.id} profile={p} label={p.name} onClick={() => onPick(p)} />
        ))}
        <div className="my-1 h-px bg-border" />
        <MenuRow label="Gerenciar perfis…" onClick={onManage} />
      </div>
    </>
  );
}

function MenuHeader({ children }: { children: string }): JSX.Element {
  return (
    <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
      {children}
    </p>
  );
}

function MenuRow({
  label,
  profile,
  onClick,
}: {
  label: string;
  profile?: TerminalProfile;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-fg hover:bg-elevated"
    >
      {profile ? (
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: profile.color ?? "var(--tw-faint, #777)" }}
        />
      ) : null}
      <span className="flex-1 truncate">{label}</span>
      {profile?.isDefault ? (
        <span className="text-[10.5px] text-faint">padrão</span>
      ) : null}
    </button>
  );
}
