import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { ipc } from "@/lib/ipc";
import { useTerminal, type TermTab } from "@/store/terminal";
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
  const setStatus = useTerminal((s) => s.setStatus);
  const [menu, setMenu] = useState<MenuState | null>(null);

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
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    try {
      fit.fit();
    } catch {
      // host ainda sem dimensões — o ResizeObserver corrige
    }
    termRef.current = term;
    fitRef.current = fit;

    // Ctrl+Shift+C / Ctrl+Shift+V e Shift+Insert não chegam ao shell: são
    // atalhos do terminal (Ctrl+C sozinho continua enviando SIGINT).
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
      return true;
    });

    const isSsh = tab.kind === "ssh";
    const unsubs: Array<() => void> = [];

    if (isSsh) {
      unsubs.push(ipc.ssh.onData(tab.id, (c) => term.write(c)));
      unsubs.push(
        ipc.ssh.onExit(tab.id, () => {
          setStatus(tab.id, "closed");
          term.write("\r\n\x1b[2m— sessão encerrada —\x1b[0m\r\n");
        }),
      );
      unsubs.push(
        ipc.ssh.onError(tab.id, (m) => {
          setStatus(tab.id, "error", m);
          term.write(`\r\n\x1b[31m${m}\x1b[0m\r\n`);
        }),
      );
      term.onData((d) => void ipc.ssh.write(tab.id, d));
    } else {
      unsubs.push(ipc.pty.onData(tab.id, (c) => term.write(c)));
      unsubs.push(
        ipc.pty.onExit(tab.id, () => {
          setStatus(tab.id, "closed");
          term.write("\r\n\x1b[2m— terminal encerrado —\x1b[0m\r\n");
        }),
      );
      term.onData((d) => void ipc.pty.write(tab.id, d));
    }

    const opening = isSsh
      ? ipc.ssh.open({
          id: tab.id,
          connectionId: tab.connectionId ?? "",
          cols: term.cols,
          rows: term.rows,
        })
      : ipc.pty.open({ id: tab.id, cols: term.cols, rows: term.rows });

    opening
      .then(() => setStatus(tab.id, "open"))
      .catch((err: unknown) => {
        const msg = (err instanceof Error ? err.message : String(err)).replace(
          /^Error:\s*/,
          "",
        );
        setStatus(tab.id, "error", msg);
        term.write(`\r\n\x1b[31m${msg}\x1b[0m\r\n`);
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
      ro.disconnect();
      for (const u of unsubs) u();
      if (isSsh) void ipc.ssh.close(tab.id);
      else void ipc.pty.close(tab.id);
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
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

  return (
    <>
      <div ref={hostRef} className="h-full w-full" onContextMenu={openMenu} />
      {menu ? (
        <TerminalMenu
          menu={menu}
          onClose={() => setMenu(null)}
          onCopy={run(copySelection)}
          onPaste={run(pasteClipboard)}
          onSelectAll={run((t) => t.selectAll())}
          onClear={run((t) => t.clear())}
        />
      ) : null}
    </>
  );
}

const MENU_WIDTH = 208;
const MENU_HEIGHT = 148;

function TerminalMenu({
  menu,
  onClose,
  onCopy,
  onPaste,
  onSelectAll,
  onClear,
}: {
  menu: MenuState;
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
