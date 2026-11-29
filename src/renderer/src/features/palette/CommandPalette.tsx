import { useEffect, useMemo, useRef, useState } from "react";
import {
  FolderTree,
  Lock,
  Monitor,
  Network,
  Plus,
  Search,
  Server,
  Settings,
  SquareTerminal,
  TerminalSquare,
  type LucideIcon,
} from "lucide-react";
import { ipc } from "@/lib/ipc";
import { connectTo } from "@/lib/actions";
import { toast } from "@/design/toast";
import { useConnections } from "@/store/connections";
import { useLibrary } from "@/store/library";
import { useTerminal } from "@/store/terminal";
import { useUi } from "@/store/ui";
import { openProfile } from "@/features/terminal/TerminalView";
import { fuzzyScore } from "./fuzzy";

interface Item {
  id: string;
  title: string;
  subtitle?: string;
  group: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
}

/** Paleta de comandos (Ctrl+K, ou Ctrl+Alt+O de qualquer lugar do Windows). */
export function CommandPalette(): JSX.Element | null {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPalette);
  const connections = useConnections((s) => s.connections);
  const profiles = useLibrary((s) => s.profiles);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Dentro do terminal Ctrl+K é do shell (apaga até o fim da linha); lá a
      // paleta abre pelo atalho global Ctrl+Alt+O.
      const inTerminal = (e.target as HTMLElement | null)?.closest?.(".xterm");
      if (
        !inTerminal &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        setOpen(!useUi.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    const off = ipc.app.onOpenPalette(() => setOpen(true));
    return () => {
      window.removeEventListener("keydown", onKey);
      off();
    };
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      if (!useConnections.getState().loaded) void useConnections.getState().load();
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const ui = useUi.getState();
    const go = (v: Parameters<typeof ui.setView>[0]) => () => ui.setView(v);
    const recent = [...connections].sort((a, b) =>
      (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? ""),
    );
    const list: Item[] = [
      ...recent.map((c) => ({
        id: `c:${c.id}`,
        title: c.name,
        subtitle: `${c.protocol.toUpperCase()} · ${c.host}${c.username ? ` · ${c.username}` : ""}`,
        group: "Conectar",
        icon: c.protocol === "rdp" ? Monitor : Server,
        keywords: `${c.host} ${c.tags.join(" ")} ${c.protocol}`,
        run: () => void connectTo(c),
      })),
      ...profiles.map((p) => ({
        id: `p:${p.id}`,
        title: p.name,
        subtitle: p.kind === "ssh" ? "Perfil SSH" : `Perfil local · ${p.shell ?? "PowerShell"}`,
        group: "Perfis de terminal",
        icon: TerminalSquare,
        keywords: "perfil terminal",
        run: () => void openProfile(p),
      })),
      { id: "a:new", title: "Nova conexão", group: "Ações", icon: Plus, run: () => ui.requestNewConnection() },
      {
        id: "a:local",
        title: "Novo terminal local",
        group: "Ações",
        icon: SquareTerminal,
        keywords: "powershell cmd shell",
        run: () => {
          useTerminal.getState().openLocal();
          ui.setView("terminal");
        },
      },
      {
        id: "a:tailscale",
        title: "Dispositivos do Tailscale",
        group: "Ações",
        icon: Network,
        keywords: "tailnet vpn importar",
        run: () => ui.setTailscaleOpen(true),
      },
      {
        id: "a:lock",
        title: "Bloquear cofre",
        group: "Ações",
        icon: Lock,
        keywords: "senha mestra",
        run: () =>
          void ipc.vault.lock().then(() => toast.info("Cofre bloqueado (se houver senha-mestra).")),
      },
      { id: "v:conn", title: "Ir para Conexões", group: "Navegar", icon: Monitor, run: go("connections") },
      { id: "v:term", title: "Ir para Terminal", group: "Navegar", icon: SquareTerminal, run: go("terminal") },
      { id: "v:files", title: "Ir para Arquivos", group: "Navegar", icon: FolderTree, run: go("files") },
      { id: "v:set", title: "Ir para Configurações", group: "Navegar", icon: Settings, keywords: "perfis identidades backup", run: go("settings") },
    ];
    return list;
  }, [connections, profiles]);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return items.slice(0, 50);
    const scored = items
      .map((it) => ({
        it,
        score: Math.max(
          fuzzyScore(q, it.title) * 2,
          fuzzyScore(q, `${it.subtitle ?? ""} ${it.keywords ?? ""}`),
        ),
      }))
      .filter((r) => r.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 50);
    // Agrupa mantendo a ordem de relevância: o grupo do melhor resultado vem
    // primeiro e cada grupo aparece uma vez só.
    const groupRank = new Map<string, number>();
    for (const r of scored) {
      if (!groupRank.has(r.it.group)) groupRank.set(r.it.group, groupRank.size);
    }
    return scored
      .map((r, i) => ({ ...r, i }))
      .sort(
        (a, b) =>
          groupRank.get(a.it.group)! - groupRank.get(b.it.group)! || a.i - b.i,
      )
      .map((r) => r.it);
  }, [items, query]);

  useEffect(() => setIndex(0), [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;

  const choose = (it: Item | undefined): void => {
    if (!it) return;
    setOpen(false);
    it.run();
  };

  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[65] flex justify-center p-6 pt-[12vh]">
      <div className="absolute inset-0 bg-bg/60" onClick={() => setOpen(false)} />
      <div
        role="dialog"
        aria-label="Paleta de comandos"
        className="rise relative flex max-h-[60vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-panel shadow-panel"
      >
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search size={15} className="text-faint" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                choose(results[index]);
              }
            }}
            placeholder="Conectar, abrir perfil, ir para…"
            aria-label="Buscar comando"
            className="h-12 flex-1 bg-transparent text-[14px] text-fg placeholder:text-faint focus:outline-none"
          />
          <kbd className="rounded border border-border px-1.5 text-[10.5px] text-faint">Esc</kbd>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-auto p-1.5">
          {results.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-faint">Nada encontrado.</p>
          ) : (
            results.map((it, i) => {
              const header = it.group !== lastGroup;
              lastGroup = it.group;
              const Icon = it.icon;
              return (
                <div key={it.id}>
                  {header ? (
                    <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
                      {it.group}
                    </p>
                  ) : null}
                  <button
                    data-idx={i}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => choose(it)}
                    className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${
                      i === index ? "bg-elevated" : ""
                    }`}
                  >
                    <Icon size={15} className={i === index ? "text-accent" : "text-faint"} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-fg">{it.title}</span>
                      {it.subtitle ? (
                        <span className="block truncate font-mono text-[11px] text-faint">
                          {it.subtitle}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="flex gap-3 border-t border-border px-3 py-1.5 text-[10.5px] text-faint">
          <span>↑↓ navegar</span>
          <span>Enter executar</span>
          <span className="ml-auto">Ctrl+K · Ctrl+Alt+O (global)</span>
        </div>
      </div>
    </div>
  );
}
