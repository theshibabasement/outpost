import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { ipc } from "@/lib/ipc";
import { useTerminal, type TermTab } from "@/store/terminal";
import { xtermTheme } from "./xtermTheme";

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

  return <div ref={hostRef} className="h-full w-full" />;
}
