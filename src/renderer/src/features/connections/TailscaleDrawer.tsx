import { useEffect, useMemo, useState } from "react";
import { Check, Download, RefreshCw } from "lucide-react";
import type { Protocol, TailscalePeer } from "@shared/types";
import { DEFAULT_PORT, DEFAULT_RDP_OPTIONS, DEFAULT_SSH_OPTIONS } from "@shared/types";
import { Drawer } from "@/design/Drawer";
import { Button, IconButton } from "@/design/Button";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { useConnections } from "@/store/connections";
import { useLibrary } from "@/store/library";
import { useUi } from "@/store/ui";

function protocolFor(p: TailscalePeer): Protocol {
  return p.os === "windows" ? "rdp" : "ssh";
}

/** Host preferido: nome MagicDNS (estável), senão o primeiro IP 100.x. */
function hostFor(p: TailscalePeer): string {
  return p.dnsName || p.ips[0] || p.hostName;
}

/**
 * Dispositivos do tailnet (via CLI local do Tailscale), com importação em um clique:
 * Windows vira RDP, o resto vira SSH (Tailscale SSH quando o nó anuncia).
 */
export function TailscaleDrawer(): JSX.Element {
  const open = useUi((s) => s.tailscaleOpen);
  const setOpen = useUi((s) => s.setTailscaleOpen);
  const status = useLibrary((s) => s.tailscale);
  const refresh = useLibrary((s) => s.refreshTailscale);
  const connections = useConnections((s) => s.connections);
  const groups = useConnections((s) => s.groups);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  const known = useMemo(() => {
    const hosts = new Set(connections.map((c) => c.host.toLowerCase()));
    return (p: TailscalePeer): boolean =>
      [p.dnsName, p.hostName, ...p.ips].some((h) => h && hosts.has(h.toLowerCase()));
  }, [connections]);

  const importPeer = async (p: TailscalePeer): Promise<void> => {
    const protocol = protocolFor(p);
    let groupId = groups.find((g) => g.name === "Tailscale")?.id;
    if (!groupId) groupId = (await useConnections.getState().saveGroup("Tailscale")).id;
    await ipc.connections.save({
      connection: {
        name: p.hostName,
        protocol,
        host: hostFor(p),
        port: DEFAULT_PORT[protocol],
        tags: ["tailscale", ...(p.tags ?? []).map((t) => t.replace(/^tag:/, ""))],
        favorite: false,
        groupId,
        rdp: protocol === "rdp" ? { ...DEFAULT_RDP_OPTIONS } : undefined,
        ssh:
          protocol === "ssh"
            ? { ...DEFAULT_SSH_OPTIONS, authMethod: p.sshEnabled ? "tailscale" : "password" }
            : undefined,
      },
    });
  };

  const run = async (peers: TailscalePeer[]): Promise<void> => {
    setBusy(true);
    try {
      for (const p of peers) await importPeer(p);
      await useConnections.getState().load();
      toast.ok(
        peers.length === 1
          ? `“${peers[0].hostName}” adicionado ao grupo Tailscale.`
          : `${peers.length} dispositivos adicionados ao grupo Tailscale.`,
      );
    } catch (err) {
      toast.error(ipcMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const peers = status?.peers ?? [];
  const missing = peers.filter((p) => !known(p));

  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      title="Dispositivos do Tailscale"
      subtitle={
        !status
          ? "Consultando…"
          : !status.installed
            ? "Tailscale não encontrado"
            : status.running
              ? `${status.tailnet ?? "tailnet"} · ${peers.filter((p) => p.online).length} online`
              : `Tailscale ${status.backendState ?? "parado"}`
      }
      width={520}
      footer={
        <>
          <IconButton label="Atualizar" onClick={() => void refresh()}>
            <RefreshCw size={14} />
          </IconButton>
          <Button
            variant="primary"
            disabled={busy || missing.length === 0}
            onClick={() => void run(missing)}
          >
            <Download size={14} /> Importar {missing.length || ""} novos
          </Button>
        </>
      }
    >
      {status && !status.installed ? (
        <div className="text-[13px] leading-relaxed text-muted">
          <p>
            O Outpost usa o app do Tailscale instalado nesta máquina (sem chave de API).
            Instale e entre no seu tailnet; os dispositivos aparecem aqui.
          </p>
          <Button
            className="mt-3"
            variant="secondary"
            onClick={() => void ipc.app.openExternal("https://tailscale.com/download/windows")}
          >
            Baixar o Tailscale
          </Button>
        </div>
      ) : status && !status.running ? (
        <p className="text-[13px] text-muted">
          O Tailscale está instalado mas não conectado. Abra o app do Tailscale e
          entre no tailnet.
          {status.error ? <span className="mt-2 block font-mono text-[11.5px] text-faint">{status.error}</span> : null}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {peers.map((p) => {
            const proto = protocolFor(p);
            const already = known(p);
            return (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-lg border border-border bg-bg/50 px-3 py-2"
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${p.online ? "bg-ok" : "bg-faint"}`}
                  aria-label={p.online ? "online" : "offline"}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-fg">
                    {p.hostName}{" "}
                    <span className="text-[11px] text-faint">
                      · {p.os || "?"}
                      {p.sshEnabled ? " · Tailscale SSH" : ""}
                    </span>
                  </p>
                  <p className="truncate font-mono text-[11px] text-faint">
                    {p.dnsName || p.ips.join(", ")}
                  </p>
                </div>
                {already ? (
                  <span className="inline-flex items-center gap-1 text-[11.5px] text-ok">
                    <Check size={13} /> salvo
                  </span>
                ) : (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run([p])}>
                    + {proto.toUpperCase()}
                  </Button>
                )}
              </div>
            );
          })}
          {peers.length === 0 && status ? (
            <p className="text-[13px] text-faint">Nenhum outro dispositivo no tailnet.</p>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}
