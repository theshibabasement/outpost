import { useEffect, useMemo, useState } from "react";
import { Search, Plus, Monitor, SearchX, Import, Network, Activity } from "lucide-react";
import type { Connection } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { connectTo } from "@/lib/actions";
import { useConnections } from "@/store/connections";
import { useLibrary } from "@/store/library";
import { useUi } from "@/store/ui";
import { Button } from "@/design/Button";
import { EmptyState } from "@/design/EmptyState";
import { Confirm } from "@/design/Confirm";
import { toast } from "@/design/toast";
import { GroupRail, FAVORITES } from "./GroupRail";
import { ConnectionRow } from "./ConnectionRow";
import { ConnectionForm } from "./ConnectionForm";
import { ConnectionMenu } from "./ConnectionMenu";
import { TailscaleDrawer } from "./TailscaleDrawer";

export function ConnectionsView(): JSX.Element {
  const loaded = useConnections((s) => s.loaded);
  const load = useConnections((s) => s.load);
  const connections = useConnections((s) => s.connections);
  const activeGroupId = useConnections((s) => s.activeGroupId);
  const query = useConnections((s) => s.query);
  const setQuery = useConnections((s) => s.setQuery);
  const selectedId = useConnections((s) => s.selectedId);
  const select = useConnections((s) => s.select);
  const toggleFavorite = useConnections((s) => s.toggleFavorite);
  const remove = useConnections((s) => s.remove);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Connection | null>(null);
  const [protocol, setProtocol] = useState<"all" | "rdp" | "ssh">("all");
  const [menu, setMenu] = useState<{ c: Connection; anchor: DOMRect } | null>(null);
  const reach = useLibrary((s) => s.reach);
  const probe = useLibrary((s) => s.probe);
  const tailscale = useLibrary((s) => s.tailscale);
  const newSignal = useUi((s) => s.newConnectionSignal);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  // Pedido de "Nova conexão" vindo da paleta de comandos.
  useEffect(() => {
    if (newSignal > 0) {
      setEditing(null);
      setFormOpen(true);
    }
  }, [newSignal]);

  // Alcance (teste de porta TCP) ao abrir a tela e a cada 2 min.
  const ids = useMemo(() => connections.map((c) => c.id).join(","), [connections]);
  useEffect(() => {
    if (!ids) return;
    const run = (): void => void probe(ids.split(","));
    run();
    const t = window.setInterval(run, 120_000);
    return () => window.clearInterval(t);
  }, [ids, probe]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return connections.filter((c) => {
      if (protocol !== "all" && c.protocol !== protocol) return false;
      if (activeGroupId === FAVORITES && !c.favorite) return false;
      if (
        activeGroupId &&
        activeGroupId !== FAVORITES &&
        c.groupId !== activeGroupId
      )
        return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.host.toLowerCase().includes(q) ||
        (c.username ?? "").toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [connections, activeGroupId, query, protocol]);

  const openNew = (): void => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (c: Connection): void => {
    setEditing(c);
    setFormOpen(true);
  };

  const handleConnect = (c: Connection): Promise<void> => connectTo(c);

  const handleImport = async (): Promise<void> => {
    try {
      const { imported } = await ipc.rdp.import();
      if (imported > 0) {
        await load();
        toast.ok(
          `${imported} ${imported === 1 ? "conexão importada" : "conexões importadas"}.`,
        );
      } else {
        toast.info("Nenhuma conexão importada.");
      }
    } catch {
      toast.error("Falha ao importar arquivos .rdp.");
    }
  };

  const confirmDelete = async (): Promise<void> => {
    if (!pendingDelete) return;
    const name = pendingDelete.name;
    await remove(pendingDelete.id);
    setPendingDelete(null);
    toast.ok(`“${name}” excluída.`);
  };

  return (
    <div className="flex h-full">
      <GroupRail />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
          <div className="relative flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, host, usuário ou tag…"
              className="h-10 w-full rounded-lg border border-border bg-bg pl-9 pr-3 text-[13px] text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
          <div className="flex shrink-0 items-center rounded-lg border border-border bg-bg p-0.5">
            {(
              [
                ["all", "Todos"],
                ["rdp", "RDP"],
                ["ssh", "SSH"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setProtocol(key)}
                className={`h-8 rounded-md px-2.5 text-[12px] font-medium transition-colors ${
                  protocol === key
                    ? "bg-elevated text-fg"
                    : "text-faint hover:text-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <IconButtonish
            label="Testar portas de todas"
            onClick={() => void probe(connections.map((c) => c.id))}
          >
            <Activity size={16} />
          </IconButtonish>
          {tailscale?.installed ? (
            <Button
              variant="secondary"
              onClick={() => useUi.getState().setTailscaleOpen(true)}
            >
              <Network size={16} /> Tailscale
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => void handleImport()}>
            <Import size={16} /> Importar .rdp
          </Button>
          <Button variant="primary" onClick={openNew}>
            <Plus size={16} /> Nova conexão
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {filtered.length === 0 ? (
            connections.length === 0 ? (
              <EmptyState
                icon={Monitor}
                title="Nenhuma conexão ainda"
                description="Crie sua primeira conexão RDP ou SSH — ou importe do OpenSSH, PuTTY, WinSCP, mRemoteNG (Configurações) e do Tailscale. Ctrl+K abre a paleta de comandos."
                action={
                  <Button variant="primary" onClick={openNew}>
                    <Plus size={16} /> Nova conexão
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={SearchX}
                title="Nada encontrado"
                description="Nenhuma conexão corresponde à busca ou ao filtro de grupo atual."
              />
            )
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
              {filtered.map((c) => (
                <ConnectionRow
                  key={c.id}
                  connection={c}
                  selected={selectedId === c.id}
                  onSelect={select}
                  onConnect={handleConnect}
                  onEdit={openEdit}
                  onDelete={setPendingDelete}
                  onToggleFavorite={toggleFavorite}
                  reach={reach[c.id]}
                  onMenu={(conn, anchor) => setMenu({ c: conn, anchor })}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {menu ? (
        <ConnectionMenu
          connection={menu.c}
          anchor={menu.anchor}
          onClose={() => setMenu(null)}
          onConnect={(c) => void handleConnect(c)}
          onEdit={openEdit}
          onDelete={setPendingDelete}
        />
      ) : null}
      <TailscaleDrawer />
      <ConnectionForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editing}
      />
      <Confirm
        open={Boolean(pendingDelete)}
        title="Excluir conexão"
        message={`Remover “${pendingDelete?.name}”? A credencial salva também será apagada. Esta ação não pode ser desfeita.`}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

function IconButtonish({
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
      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-panel2 text-muted transition-colors hover:border-borderStrong hover:bg-elevated hover:text-fg"
    >
      {children}
    </button>
  );
}
