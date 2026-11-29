import { useState } from "react";
import { ArrowLeftRight, Network, SquareTerminal, X } from "lucide-react";
import { ipc } from "@/lib/ipc";
import { useLibrary } from "@/store/library";
import { useTerminal } from "@/store/terminal";
import { useUi } from "@/store/ui";

/**
 * Status útil para o operador: sessões abertas, túneis ativos e o Tailscale.
 * (Antes mostrava "Backend conectado", que não significava nada para o usuário.)
 */
export function StatusBar(): JSX.Element {
  const tabs = useTerminal((s) => s.tabs);
  const tunnels = useLibrary((s) => s.tunnels);
  const ts = useLibrary((s) => s.tailscale);
  const [showTunnels, setShowTunnels] = useState(false);

  const openSessions = tabs.filter((t) => t.status === "open").length;
  const userTunnels = tunnels.filter((t) => !t.forRdp);

  return (
    <footer className="relative flex h-7 shrink-0 items-center justify-between border-t border-border bg-panel px-3 text-[11px] text-faint">
      <div className="flex items-center gap-4">
        <button
          onClick={() => useUi.getState().setView("terminal")}
          className="inline-flex items-center gap-1.5 hover:text-muted"
        >
          <SquareTerminal size={12} />
          {openSessions} {openSessions === 1 ? "sessão" : "sessões"}
        </button>

        <button
          onClick={() => setShowTunnels((v) => !v)}
          className={`inline-flex items-center gap-1.5 hover:text-muted ${
            tunnels.length ? "text-ok" : ""
          }`}
        >
          <ArrowLeftRight size={12} />
          {tunnels.length} {tunnels.length === 1 ? "túnel" : "túneis"}
        </button>

        {ts?.installed ? (
          <button
            onClick={() => useUi.getState().setTailscaleOpen(true)}
            className="inline-flex items-center gap-1.5 hover:text-muted"
            title={ts.tailnet ? `Tailnet: ${ts.tailnet}` : undefined}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${ts.running ? "bg-ok" : "bg-faint"}`}
            />
            <Network size={12} />
            Tailscale {ts.running ? `· ${ts.peers.filter((p) => p.online).length} online` : "desligado"}
          </button>
        ) : null}
      </div>
      <span className="tabular-nums">Outpost v{__APP_VERSION__}</span>

      {showTunnels ? (
        <>
          <div className="fixed inset-0 z-30" onPointerDown={() => setShowTunnels(false)} />
          <div className="rise absolute bottom-8 left-24 z-40 w-80 rounded-xl border border-border bg-panel p-2 text-[12px] shadow-panel">
            <p className="px-1.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
              Túneis ativos
            </p>
            {tunnels.length === 0 ? (
              <p className="px-1.5 pb-1 text-faint">
                Nenhum. Configure túneis na conexão SSH e abra pelo menu dela.
              </p>
            ) : (
              tunnels.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-elevated"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-fg">
                      {t.forRdp ? "RDP via " : ""}
                      {t.connectionName}
                      {t.spec.name ? ` · ${t.spec.name}` : ""}
                    </span>
                    <span className="block truncate font-mono text-[11px] text-faint">
                      127.0.0.1:{t.localPort}{" "}
                      {t.spec.kind === "dynamic"
                        ? "→ SOCKS5"
                        : `→ ${t.spec.remoteHost}:${t.spec.remotePort}`}
                    </span>
                  </span>
                  {t.forRdp ? null : (
                    <button
                      aria-label="Encerrar túnel"
                      onClick={() => void ipc.tunnels.stop(t.id)}
                      className="rounded p-1 text-faint hover:text-fg"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))
            )}
            {userTunnels.length > 1 ? (
              <button
                onClick={() => userTunnels.forEach((t) => void ipc.tunnels.stop(t.id))}
                className="mt-1 w-full rounded-lg px-1.5 py-1 text-left text-danger hover:bg-danger/10"
              >
                Encerrar todos
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </footer>
  );
}
