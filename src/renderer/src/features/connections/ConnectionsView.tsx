import { useEffect, useMemo, useState } from "react";
import { Search, Plus, Monitor, SearchX, Import } from "lucide-react";
import type { Connection } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { useConnections } from "@/store/connections";
import { useTerminal } from "@/store/terminal";
import { useUi } from "@/store/ui";
import { Button } from "@/design/Button";
import { EmptyState } from "@/design/EmptyState";
import { Confirm } from "@/design/Confirm";
import { toast } from "@/design/toast";
import { GroupRail, FAVORITES } from "./GroupRail";
import { ConnectionRow } from "./ConnectionRow";
import { ConnectionForm } from "./ConnectionForm";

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

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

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

  const handleConnect = async (c: Connection): Promise<void> => {
    if (c.protocol === "rdp") {
      try {
        await ipc.rdp.connect(c.id);
        toast.ok(`Abrindo “${c.name}” no Cliente de Área de Trabalho Remota…`);
        void load();
      } catch {
        toast.error("Não foi possível iniciar a conexão RDP.");
      }
    } else {
      useTerminal.getState().openSsh(c);
      useUi.getState().setView("terminal");
    }
  };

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
                description="Crie sua primeira conexão RDP ou SSH. Você poderá organizá-las em grupos, marcar favoritas e conectar com um clique."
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
                />
              ))}
            </div>
          )}
        </div>
      </div>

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
