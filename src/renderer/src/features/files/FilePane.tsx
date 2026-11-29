import { useState, type DragEvent, type MouseEvent } from "react";
import {
  Folder,
  File as FileIcon,
  Link2,
  HardDrive,
  ArrowUp,
  RotateCw,
  FolderPlus,
  Trash2,
  Pencil,
  FilePenLine,
  ArrowRight,
  ArrowLeft,
  Server,
  Plug,
  Unplug,
  X,
  Check,
} from "lucide-react";
import type { Connection, FileEntry } from "@shared/types";
import { Button, IconButton } from "@/design/Button";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { Confirm } from "@/design/Confirm";
import { toast } from "@/design/toast";
import { useConnections } from "@/store/connections";
import { useFiles, type Side } from "@/store/files";
import { localUp, remoteUp, formatSize, relativeOrEmpty } from "./paths";

const DND_FILES = "application/x-outpost-files";

function kindIcon(entry: FileEntry, isDrive: boolean): JSX.Element {
  if (isDrive) return <HardDrive size={15} className="text-muted" />;
  if (entry.kind === "dir") return <Folder size={15} className="text-accent" />;
  if (entry.kind === "link") return <Link2 size={15} className="text-faint" />;
  return <FileIcon size={15} className="text-faint" />;
}

export function FilePane({ side }: { side: Side }): JSX.Element {
  const pane = useFiles((s) => s[side]);
  const navLocal = useFiles((s) => s.navLocal);
  const navRemote = useFiles((s) => s.navRemote);
  const refreshLocal = useFiles((s) => s.refreshLocal);
  const refreshRemote = useFiles((s) => s.refreshRemote);
  const connectRemote = useFiles((s) => s.connectRemote);
  const disconnectRemote = useFiles((s) => s.disconnectRemote);
  const toggleSelect = useFiles((s) => s.toggleSelect);
  const mkdir = useFiles((s) => s.mkdir);
  const renameEntry = useFiles((s) => s.rename);
  const remove = useFiles((s) => s.remove);
  const transfer = useFiles((s) => s.transfer);
  const remote = useFiles((s) => s.remote);

  // Filtrar FORA do seletor: um seletor que retorna .filter() devolve um array novo a
  // cada render e dispara loop infinito no zustand v5 (tela branca).
  const allConnections = useConnections((s) => s.connections);
  const sshConns = allConnections.filter((c) => c.protocol === "ssh");

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [pickConn, setPickConn] = useState("");

  const isRemote = side === "remote";
  const connected = !isRemote || remote.connected;
  const selectedEntries = pane.entries.filter((e) =>
    pane.selected.includes(e.path),
  );

  const navigate = (path: string | null): void => {
    if (isRemote) {
      if (path !== null) void navRemote(path);
    } else {
      void navLocal(path);
    }
  };

  const goUp = (): void => {
    if (isRemote) navigate(remoteUp(pane.path));
    else navigate(pane.isDrives ? pane.path || null : localUp(pane.path));
  };

  const refresh = (): void =>
    void (isRemote ? refreshRemote() : refreshLocal());

  // Remoto: arquivo abre no editor local e volta ao servidor a cada salvamento.
  const editRemote = async (entry: FileEntry): Promise<void> => {
    if (!remote.sessionId) return;
    try {
      await ipc.sftp.edit(remote.sessionId, entry.path);
      toast.info(`“${entry.name}” aberto no editor. Ao salvar, o Outpost reenvia.`);
    } catch (err) {
      toast.error(ipcMessage(err, "Não foi possível abrir o arquivo."));
    }
  };

  const openEntry = (entry: FileEntry): void => {
    if (entry.kind === "dir") navigate(entry.path);
    else if (isRemote && entry.kind === "file") void editRemote(entry);
  };

  const commitCreate = async (): Promise<void> => {
    const name = newName.trim();
    setCreating(false);
    setNewName("");
    if (!name) return;
    try {
      await mkdir(side, name);
    } catch {
      toast.error("Não foi possível criar a pasta.");
    }
  };

  const commitRename = async (entry: FileEntry): Promise<void> => {
    const name = renameValue.trim();
    setRenaming(null);
    if (!name || name === entry.name) return;
    try {
      await renameEntry(side, entry, name);
    } catch {
      toast.error("Não foi possível renomear.");
    }
  };

  const doDelete = async (): Promise<void> => {
    setConfirmDel(false);
    try {
      await remove(side, selectedEntries);
      toast.ok(`${selectedEntries.length} item(ns) excluído(s).`);
    } catch {
      toast.error("Falha ao excluir.");
    }
  };

  const doTransfer = (): void => {
    const files = selectedEntries.filter(
      (e) => e.kind === "file" || e.kind === "dir",
    );
    if (files.length === 0) {
      toast.info("Selecione arquivos ou pastas.");
      return;
    }
    void transfer(files, isRemote ? "download" : "upload");
  };

  // ---- Drag & drop entre painéis ----
  const onRowDragStart = (e: DragEvent, entry: FileEntry): void => {
    const paths = pane.selected.includes(entry.path)
      ? pane.selected
      : [entry.path];
    e.dataTransfer.setData(DND_FILES, JSON.stringify({ side, paths }));
    e.dataTransfer.effectAllowed = "copy";
  };

  const onPaneDragOver = (e: DragEvent): void => {
    if (!connected || !e.dataTransfer.types.includes(DND_FILES)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDropActive(true);
  };

  const onPaneDrop = (e: DragEvent): void => {
    setDropActive(false);
    const raw = e.dataTransfer.getData(DND_FILES);
    if (!raw) return;
    e.preventDefault();
    const data = JSON.parse(raw) as { side: Side; paths: string[] };
    if (data.side === side) return; // mesmo painel: ignora
    const sourcePane = useFiles.getState()[data.side];
    const entries = sourcePane.entries.filter(
      (en) =>
        data.paths.includes(en.path) && (en.kind === "file" || en.kind === "dir"),
    );
    if (entries.length === 0) {
      toast.info("Nada para transferir (links simbólicos ficam de fora).");
      return;
    }
    // soltar no remoto = upload; soltar no local = download
    void transfer(entries, side === "remote" ? "upload" : "download");
  };

  // ---- Tela de conexão do painel remoto ----
  if (isRemote && !connected) {
    return (
      <div className="flex h-full flex-col">
        <PaneHeaderShell title="Remoto" icon={<Server size={14} />} />
        <div className="grid flex-1 place-items-center p-6">
          <div className="flex w-full max-w-xs flex-col items-center text-center">
            <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-border bg-panel2 text-muted">
              <Server size={20} />
            </div>
            <h3 className="text-[14px] font-semibold text-fg">
              Conectar via SFTP
            </h3>
            <p className="mt-1 text-[12.5px] text-muted">
              Escolha uma conexão SSH para navegar nos arquivos do servidor.
            </p>
            {remote.error ? (
              <p className="mt-2 text-[12px] text-danger">{remote.error}</p>
            ) : null}
            <select
              value={pickConn}
              onChange={(e) => setPickConn(e.target.value)}
              className="mt-4 h-10 w-full rounded-lg border border-border bg-bg px-3 text-[13px] text-fg focus:border-accent/60 focus:outline-none"
            >
              <option value="">Selecione uma conexão SSH…</option>
              {sshConns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.host})
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              className="mt-3 w-full"
              disabled={!pickConn || remote.loading}
              onClick={() => {
                const conn = sshConns.find(
                  (c) => c.id === pickConn,
                ) as Connection;
                if (conn) void connectRemote(conn);
              }}
            >
              <Plug size={15} /> {remote.loading ? "Conectando…" : "Conectar"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex h-full flex-col ${dropActive ? "ring-2 ring-inset ring-accent/60" : ""}`}
      onDragOver={onPaneDragOver}
      onDragLeave={() => setDropActive(false)}
      onDrop={onPaneDrop}
    >
      <PaneHeaderShell
        title={
          isRemote
            ? `Remoto · ${remote.path || "/"}`
            : pane.isDrives
              ? "Local · Este PC"
              : `Local · ${pane.path}`
        }
        icon={isRemote ? <Server size={14} /> : <HardDrive size={14} />}
        actions={
          <>
            <IconButton label="Acima" onClick={goUp}>
              <ArrowUp size={15} />
            </IconButton>
            <IconButton label="Atualizar" onClick={refresh}>
              <RotateCw size={15} />
            </IconButton>
            {!pane.isDrives ? (
              <IconButton
                label="Nova pasta"
                onClick={() => {
                  setCreating(true);
                  setNewName("");
                }}
              >
                <FolderPlus size={15} />
              </IconButton>
            ) : null}
            {selectedEntries.length > 0 ? (
              <IconButton label="Excluir" onClick={() => setConfirmDel(true)}>
                <Trash2 size={15} />
              </IconButton>
            ) : null}
            {remote.connected &&
            selectedEntries.some((e) => e.kind === "file" || e.kind === "dir") ? (
              <IconButton
                label={
                  isRemote ? "Baixar para o local" : "Enviar para o remoto"
                }
                onClick={doTransfer}
              >
                {isRemote ? <ArrowLeft size={15} /> : <ArrowRight size={15} />}
              </IconButton>
            ) : null}
            {isRemote ? (
              <IconButton label="Desconectar" onClick={disconnectRemote}>
                <Unplug size={15} />
              </IconButton>
            ) : null}
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto">
        {creating ? (
          <InlineInput
            value={newName}
            onChange={setNewName}
            onCommit={() => void commitCreate()}
            onCancel={() => setCreating(false)}
            placeholder="Nome da nova pasta"
          />
        ) : null}

        {pane.entries.map((entry) => {
          const selected = pane.selected.includes(entry.path);
          const isRenaming = renaming === entry.path;
          return (
            <div
              key={entry.path}
              draggable={!pane.isDrives && !isRenaming}
              onDragStart={(e) => onRowDragStart(e, entry)}
              onClick={(e: MouseEvent) =>
                toggleSelect(side, entry.path, e.ctrlKey || e.metaKey)
              }
              onDoubleClick={() => openEntry(entry)}
              className={`group flex cursor-default items-center gap-2.5 px-3 py-1.5 text-[12.5px] transition-colors ${
                selected
                  ? "bg-accent-soft/40 text-fg"
                  : "text-muted hover:bg-panel2"
              }`}
            >
              {kindIcon(entry, Boolean(pane.isDrives))}
              {isRenaming ? (
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={() => void commitRename(entry)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void commitRename(entry);
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  className="h-6 flex-1 rounded border border-accent/50 bg-bg px-1.5 text-[12.5px] text-fg focus:outline-none"
                />
              ) : (
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              )}
              {!pane.isDrives && !isRenaming ? (
                <>
                  <span className="shrink-0 text-[11px] tabular-nums text-faint">
                    {entry.kind === "file" ? formatSize(entry.size) : ""}
                  </span>
                  <span className="hidden w-24 shrink-0 text-right text-[11px] text-faint xl:block">
                    {relativeOrEmpty(entry.modified)}
                  </span>
                  {isRemote && entry.kind === "file" ? (
                    <button
                      aria-label="Editar no editor local"
                      title="Editar no editor local (reenvia ao salvar)"
                      onClick={(e) => {
                        e.stopPropagation();
                        void editRemote(entry);
                      }}
                      className="shrink-0 text-faint opacity-0 transition-opacity hover:text-fg group-hover:opacity-100"
                    >
                      <FilePenLine size={13} />
                    </button>
                  ) : null}
                  <button
                    aria-label="Renomear"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenaming(entry.path);
                      setRenameValue(entry.name);
                    }}
                    className="shrink-0 text-faint opacity-0 transition-opacity hover:text-fg group-hover:opacity-100"
                  >
                    <Pencil size={13} />
                  </button>
                </>
              ) : null}
            </div>
          );
        })}

        {pane.entries.length === 0 && !pane.loading ? (
          <p className="px-3 py-6 text-center text-[12px] text-faint">
            Pasta vazia.
          </p>
        ) : null}
      </div>

      <Confirm
        open={confirmDel}
        title="Excluir itens"
        message={`Excluir ${selectedEntries.length} item(ns)? Esta ação não pode ser desfeita.`}
        onConfirm={() => void doDelete()}
        onCancel={() => setConfirmDel(false)}
      />
    </div>
  );
}

function PaneHeaderShell({
  title,
  icon,
  actions,
}: {
  title: string;
  icon: JSX.Element;
  actions?: JSX.Element;
}): JSX.Element {
  return (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
      <span className="text-accent">{icon}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted">
        {title}
      </span>
      {actions ? (
        <div className="flex shrink-0 items-center gap-0.5">{actions}</div>
      ) : null}
    </header>
  );
}

function InlineInput({
  value,
  onChange,
  onCommit,
  onCancel,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  placeholder: string;
}): JSX.Element {
  return (
    <div className="flex items-center gap-2 border-b border-border bg-panel2 px-3 py-1.5">
      <FolderPlus size={15} className="text-accent" />
      <input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onCommit();
          if (e.key === "Escape") onCancel();
        }}
        placeholder={placeholder}
        className="h-6 flex-1 rounded border border-accent/50 bg-bg px-1.5 text-[12.5px] text-fg focus:outline-none"
      />
      <IconButton label="Confirmar" onClick={onCommit}>
        <Check size={14} />
      </IconButton>
      <IconButton label="Cancelar" onClick={onCancel}>
        <X size={14} />
      </IconButton>
    </div>
  );
}
