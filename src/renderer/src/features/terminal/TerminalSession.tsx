import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { ChevronDown, ChevronUp, RotateCw, X } from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { toast } from "@/design/toast";
import { useConnections } from "@/store/connections";
import { useTerminal, writeToTab, type TermTab } from "@/store/terminal";
import { xtermTheme } from "./xtermTheme";

// Helpers no escopo do módulo: são estáveis, então podem ser usados dentro do
// efeito de montagem sem entrar nas dependências dele.
async function copySelection(term: Terminal): Promise<void> {
  const sel = term.getSelection();
  if (!sel) return;
  await ipc.clipboard.write(sel);
  term.clearSelection();
}

// Clipboard vem do main: navigator.clipboard.readText() depende de permissão no
// Electron. term.paste respeita o bracketed paste do shell.
async function pasteClipboard(term: Terminal): Promise<void> {
  const text = await ipc.clipboard.read();
  if (text) term.paste(text);
}

/** Máximo de reconexões automáticas seguidas antes de desistir. */
const MAX_RETRIES = 3;

interface MenuState {
  x: number;
  y: number;
  hasSelection: boolean;
}

export function TerminalSession({
  tab,
  active,
}: {
  tab: TermTab;
  active: boolean;
}): JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const setStatus = useTerminal((s) => s.setStatus);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      fontFamily:
        '"JetBrains Mono Variable", "Cascadia Code", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.2,
      cursorBlink: true,
      theme: xtermTheme,
      allowProposedApi: true,
      scrollback: 10000,
    });
    const fit = new FitAddon();
    const search = new SearchAddon();
    term.loadAddon(fit);
    term.loadAddon(search);
    // Links clicáveis abrem no navegador (o main só aceita https).
    term.loadAddon(
      new WebLinksAddon((_e, uri) => void ipc.app.openExternal(uri)),
    );
    term.open(host);
    try {
      fit.fit();
    } catch {
      // host ainda sem dimensões — o ResizeObserver corrige
    }
    termRef.current = term;
    fitRef.current = fit;
    searchRef.current = search;

    // Ctrl+Shift+C / Ctrl+Shift+V / Shift+Insert / Ctrl+Shift+F não chegam ao
    // shell: são atalhos do terminal (Ctrl+C sozinho continua enviando SIGINT).
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const key = e.key.toLowerCase();
      if (e.ctrlKey && e.shiftKey && key === "c") {
        void copySelection(term);
        return false;
      }
      const paste =
        (e.ctrlKey && e.shiftKey && key === "v") ||
        (e.shiftKey && key === "insert");
      if (paste) {
        void pasteClipboard(term);
        return false;
      }
      if (e.ctrlKey && e.shiftKey && key === "f") {
        setSearchOpen(true);
        setTimeout(() => searchInputRef.current?.select(), 0);
        return false;
      }
      return true;
    });

    const isSsh = tab.kind === "ssh";
    const unsubs: Array<() => void> = [];
    let ended = false;

    // Reconexão automática: só SSH, só se a conexão pedir, com backoff 2s/4s/8s.
    const maybeReconnect = (): void => {
      if (!isSsh || ended) return;
      ended = true;
      const conn = useConnections
        .getState()
        .connections.find((c) => c.id === tab.connectionId);
      const retries = tab.retries ?? 0;
      if (!conn?.ssh?.autoReconnect || retries >= MAX_RETRIES) return;
      const delay = 2000 * 2 ** retries;
      term.write(
        `\x1b[2m— reconectando em ${delay / 1000}s (tentativa ${retries + 1}/${MAX_RETRIES}) —\x1b[0m\r\n`,
      );
      const t = window.setTimeout(
        () => useTerminal.getState().restart(tab.id, retries + 1),
        delay,
      );
      unsubs.push(() => window.clearTimeout(t));
    };

    if (isSsh) {
      unsubs.push(ipc.ssh.onData(tab.id, (c) => term.write(c)));
      unsubs.push(
        ipc.ssh.onExit(tab.id, () => {
          setStatus(tab.id, "closed");
          term.write("\r\n\x1b[2m— sessão encerrada —\x1b[0m\r\n");
          maybeReconnect();
        }),
      );
      unsubs.push(
        ipc.ssh.onError(tab.id, (m) => {
          setStatus(tab.id, "error", m);
          term.write(`\r\n\x1b[31m${m}\x1b[0m\r\n`);
        }),
      );
    } else {
      unsubs.push(ipc.pty.onData(tab.id, (c) => term.write(c)));
      unsubs.push(
        ipc.pty.onExit(tab.id, () => {
          setStatus(tab.id, "closed");
          term.write("\r\n\x1b[2m— terminal encerrado —\x1b[0m\r\n");
        }),
      );
    }

    // Entrada: com broadcast ligado, o que se digita na aba ativa vai para todas
    // as abas abertas (só a ativa recebe teclado, então não há eco em cadeia).
    term.onData((d) => {
      const st = useTerminal.getState();
      if (st.broadcast && st.activeId === tab.id) {
        for (const t of st.tabs) void writeToTab(t, d, ipc);
        return;
      }
      if (isSsh) void ipc.ssh.write(tab.id, d);
      else void ipc.pty.write(tab.id, d);
    });

    const opening = isSsh
      ? ipc.ssh.open({
          id: tab.id,
          connectionId: tab.connectionId ?? "",
          cols: term.cols,
          rows: term.rows,
          cwd: tab.sshStart?.cwd,
          startup: tab.sshStart?.startup,
        })
      : ipc.pty.open({
          id: tab.id,
          cols: term.cols,
          rows: term.rows,
          shell: tab.spawn?.shell,
          args: tab.spawn?.args,
          cwd: tab.spawn?.cwd,
          env: tab.spawn?.env,
          startup: tab.spawn?.startup,
        });

    opening
      .then(() => setStatus(tab.id, "open"))
      .catch((err: unknown) => {
        const msg = ipcMessage(err, "Falha ao abrir a sessão.");
        setStatus(tab.id, "error", msg);
        term.write(`\r\n\x1b[31m${msg}\x1b[0m\r\n`);
        // Recusa de host key ou de autenticação não melhora tentando de novo.
        if (!/chave do servidor|Autenticação recusada/.test(msg)) {
          maybeReconnect();
        }
      });

    const ro = new ResizeObserver(() => {
      // Nunca ajustar com o container oculto/sem tamanho: o FitAddon reduziria a
      // poucas colunas e reflowaria o histórico (margem direita "quebrada").
      if (host.clientWidth === 0 || host.clientHeight === 0) return;
      try {
        fit.fit();
        if (isSsh) void ipc.ssh.resize(tab.id, term.cols, term.rows);
        else void ipc.pty.resize(tab.id, term.cols, term.rows);
      } catch {
        // dimensões inválidas durante layout
      }
    });
    ro.observe(host);

    return () => {
      ended = true;
      ro.disconnect();
      for (const u of unsubs) u();
      void ipc.sessionLog.stop(tab.id);
      if (isSsh) void ipc.ssh.close(tab.id);
      else void ipc.pty.close(tab.id);
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      searchRef.current = null;
    };
    // tab.retries/spawn/sshStart são fixos por id (restart gera id novo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.kind, tab.connectionId, setStatus]);

  // Ao reativar a aba (estava oculta = 0px), reajusta e foca.
  useEffect(() => {
    if (!active) return;
    const t = window.setTimeout(() => {
      try {
        fitRef.current?.fit();
        termRef.current?.focus();
      } catch {
        // ignora
      }
    }, 40);
    return () => window.clearTimeout(t);
  }, [active]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const openMenu = (e: MouseEvent): void => {
    e.preventDefault();
    const term = termRef.current;
    if (!term) return;
    setMenu({ x: e.clientX, y: e.clientY, hasSelection: term.hasSelection() });
  };

  const run = (action: (term: Terminal) => void | Promise<void>) => () => {
    const term = termRef.current;
    setMenu(null);
    if (!term) return;
    void Promise.resolve(action(term)).finally(() => term.focus());
  };

  const find = (forward: boolean): void => {
    const s = searchRef.current;
    if (!s || !query) return;
    const opts = {
      decorations: {
        matchOverviewRuler: "#b8860b",
        activeMatchColorOverviewRuler: "#f5b942",
        activeMatchBackground: "#f5b94266",
      },
    };
    if (forward) s.findNext(query, opts);
    else s.findPrevious(query, opts);
  };

  const closeSearch = (): void => {
    setSearchOpen(false);
    searchRef.current?.clearDecorations();
    termRef.current?.focus();
  };

  const toggleLog = async (): Promise<void> => {
    try {
      if (tab.logPath) {
        await ipc.sessionLog.stop(tab.id);
        useTerminal.getState().patch(tab.id, { logPath: undefined });
        toast.info("Gravação da sessão encerrada.");
      } else {
        const path = await ipc.sessionLog.start(tab.id, tab.title);
        useTerminal.getState().patch(tab.id, { logPath: path });
        toast.ok("Gravando a sessão em arquivo.");
      }
    } catch (err) {
      toast.error(ipcMessage(err));
    }
  };

  const ended = tab.status === "closed" || tab.status === "error";

  return (
    <>
      <div ref={hostRef} className="h-full w-full" onContextMenu={openMenu} />

      {searchOpen ? (
        <div className="rise absolute right-4 top-3 z-20 flex items-center gap-1 rounded-lg border border-border bg-panel p-1 shadow-panel">
          <input
            ref={searchInputRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") find(!e.shiftKey);
              if (e.key === "Escape") closeSearch();
            }}
            placeholder="Buscar no terminal…"
            aria-label="Buscar no terminal"
            className="h-7 w-56 rounded-md bg-bg px-2 text-[12.5px] text-fg placeholder:text-faint focus:outline-none"
          />
          <SearchBtn label="Anterior (Shift+Enter)" onClick={() => find(false)}>
            <ChevronUp size={14} />
          </SearchBtn>
          <SearchBtn label="Próximo (Enter)" onClick={() => find(true)}>
            <ChevronDown size={14} />
          </SearchBtn>
          <SearchBtn label="Fechar (Esc)" onClick={closeSearch}>
            <X size={14} />
          </SearchBtn>
        </div>
      ) : null}

      {ended ? (
        <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2 rounded-lg border border-border bg-panel px-3 py-1.5 text-[12px] text-muted shadow-panel">
          {tab.status === "error" ? "Sessão com erro" : "Sessão encerrada"}
          <button
            onClick={() => useTerminal.getState().restart(tab.id)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-accent hover:bg-elevated"
          >
            <RotateCw size={12} /> Reabrir
          </button>
        </div>
      ) : null}

      {menu ? (
        <TerminalMenu
          menu={menu}
          logging={Boolean(tab.logPath)}
          onClose={() => setMenu(null)}
          onCopy={run(copySelection)}
          onPaste={run(pasteClipboard)}
          onSelectAll={run((t) => t.selectAll())}
          onClear={run((t) => t.clear())}
          onSearch={() => {
            setMenu(null);
            setSearchOpen(true);
          }}
          onToggleLog={() => {
            setMenu(null);
            void toggleLog();
          }}
        />
      ) : null}
    </>
  );
}

function SearchBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: JSX.Element;
}): JSX.Element {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-elevated hover:text-fg"
    >
      {children}
    </button>
  );
}

const MENU_WIDTH = 208;
const MENU_HEIGHT = 230;

function TerminalMenu({
  menu,
  logging,
  onClose,
  onCopy,
  onPaste,
  onSelectAll,
  onClear,
  onSearch,
  onToggleLog,
}: {
  menu: MenuState;
  logging: boolean;
  onSearch: () => void;
  onToggleLog: () => void;
  onClose: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onSelectAll: () => void;
  onClear: () => void;
}): JSX.Element {
  // Mantém o menu dentro da janela quando o clique é perto da borda.
  const left = Math.min(menu.x, window.innerWidth - MENU_WIDTH - 8);
  const top = Math.min(menu.y, window.innerHeight - MENU_HEIGHT - 8);

  return (
    <div
      className="fixed inset-0 z-[60]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="absolute inset-0" onPointerDown={onClose} />
      <div
        role="menu"
        aria-label="Ações do terminal"
        style={{ left, top, width: MENU_WIDTH }}
        className="rise absolute rounded-xl border border-border bg-panel p-1 shadow-panel"
      >
        <MenuItem
          label="Copiar"
          hint="Ctrl+Shift+C"
          disabled={!menu.hasSelection}
          onClick={onCopy}
        />
        <MenuItem label="Colar" hint="Ctrl+Shift+V" onClick={onPaste} />
        <div className="my-1 h-px bg-border" />
        <MenuItem label="Selecionar tudo" onClick={onSelectAll} />
        <MenuItem label="Limpar" onClick={onClear} />
        <div className="my-1 h-px bg-border" />
        <MenuItem label="Buscar…" hint="Ctrl+Shift+F" onClick={onSearch} />
        <MenuItem
          label={logging ? "Parar gravação" : "Gravar sessão em arquivo"}
          onClick={onToggleLog}
        />
      </div>
    </div>
  );
}

function MenuItem({
  label,
  hint,
  disabled,
  onClick,
}: {
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-4 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-fg transition-colors hover:bg-elevated disabled:pointer-events-none disabled:opacity-40"
    >
      <span>{label}</span>
      {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
    </button>
  );
}
