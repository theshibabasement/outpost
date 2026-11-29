import {
  Activity,
  ArrowLeftRight,
  FolderOpen,
  FolderTree,
  HardDrive,
  Pencil,
  Plug,
  Power,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { Connection } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { toast } from "@/design/toast";
import { useFiles } from "@/store/files";
import { useLibrary } from "@/store/library";
import { useUi } from "@/store/ui";

interface Entry {
  label: string;
  icon: LucideIcon;
  run: () => void | Promise<void>;
  danger?: boolean;
  hint?: string;
}

/** Ações secundárias de uma conexão (botão “…” ou clique direito na linha). */
export function ConnectionMenu({
  connection: c,
  anchor,
  onClose,
  onConnect,
  onEdit,
  onDelete,
}: {
  connection: Connection;
  anchor: DOMRect;
  onClose: () => void;
  onConnect: (c: Connection) => void;
  onEdit: (c: Connection) => void;
  onDelete: (c: Connection) => void;
}): JSX.Element {
  const active = useLibrary((s) => s.tunnels);

  const wrap =
    (fn: () => void | Promise<void>, fallback: string) => async (): Promise<void> => {
      try {
        await fn();
      } catch (err) {
        toast.error(ipcMessage(err, fallback));
      }
    };

  const entries: (Entry | "sep")[] = [
    { label: "Conectar", icon: Plug, run: () => onConnect(c) },
  ];

  if (c.protocol === "ssh") {
    entries.push({
      label: "Abrir arquivos (SFTP)",
      icon: FolderTree,
      run: () => {
        useUi.getState().setView("files");
        void useFiles.getState().connectRemote(c);
      },
    });
    for (const t of c.ssh?.tunnels ?? []) {
      const id = `${c.id}:${t.id}`;
      const running = active.find((a) => a.id === id);
      const desc =
        t.kind === "dynamic"
          ? `SOCKS5 :${running?.localPort ?? (t.localPort || "auto")}`
          : `:${running?.localPort ?? (t.localPort || "auto")} → ${t.remoteHost}:${t.remotePort}`;
      entries.push({
        label: `${running ? "Encerrar" : "Abrir"} túnel ${t.name ?? ""}`.trim(),
        hint: desc,
        icon: ArrowLeftRight,
        run: wrap(async () => {
          if (running) {
            await ipc.tunnels.stop(id);
            toast.info("Túnel encerrado.");
          } else {
            const r = await ipc.tunnels.start(c.id, t.id);
            toast.ok(`Túnel aberto em 127.0.0.1:${r.localPort}.`);
          }
        }, "Não foi possível abrir o túnel."),
      });
    }
  } else {
    entries.push(
      {
        label: "Abrir no Explorer",
        hint: `\\\\${c.host}\\${c.rdp?.smbShare || "C$"}`,
        icon: FolderOpen,
        run: wrap(async () => {
          await ipc.rdp.openExplorer(c.id);
        }, "Não foi possível abrir o compartilhamento."),
      },
      {
        label: "Abrir em Arquivos (SMB)",
        icon: HardDrive,
        run: wrap(async () => {
          const unc = await ipc.rdp.mountShare(c.id);
          useUi.getState().openLocalPathInFiles(unc);
        }, "Não foi possível acessar o compartilhamento."),
      },
    );
  }

  entries.push(
    "sep",
    {
      label: "Testar porta",
      icon: Activity,
      run: async () => {
        await useLibrary.getState().probe([c.id]);
        const r = useLibrary.getState().reach[c.id];
        if (r?.reachable) toast.ok(`${c.host}:${c.port} respondeu em ${r.latencyMs} ms.`);
        else toast.error(`${c.host}:${c.port} não respondeu.`);
      },
    },
  );
  if (c.macAddress) {
    entries.push({
      label: "Ligar (Wake-on-LAN)",
      icon: Power,
      run: wrap(async () => {
        await ipc.net.wake(c.id);
        toast.ok("Pacote Wake-on-LAN enviado.");
      }, "Falha ao enviar o Wake-on-LAN."),
    });
  }
  entries.push(
    "sep",
    { label: "Editar", icon: Pencil, run: () => onEdit(c) },
    { label: "Excluir", icon: Trash2, run: () => onDelete(c), danger: true },
  );

  const width = 260;
  const left = Math.min(anchor.left, window.innerWidth - width - 8);
  const top = Math.min(anchor.bottom + 4, window.innerHeight - 40 * entries.length);

  return (
    <div className="fixed inset-0 z-[60]" onContextMenu={(e) => e.preventDefault()}>
      <div className="absolute inset-0" onPointerDown={onClose} />
      <div
        role="menu"
        aria-label={`Ações de ${c.name}`}
        style={{ left, top: Math.max(8, top), width }}
        className="rise absolute rounded-xl border border-border bg-panel p-1 shadow-panel"
      >
        {entries.map((e, i) =>
          e === "sep" ? (
            <div key={`s${i}`} className="my-1 h-px bg-border" />
          ) : (
            <button
              key={e.label}
              role="menuitem"
              onClick={() => {
                onClose();
                void e.run();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] hover:bg-elevated ${
                e.danger ? "text-danger" : "text-fg"
              }`}
            >
              <e.icon size={14} className={e.danger ? "" : "text-faint"} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{e.label}</span>
                {e.hint ? (
                  <span className="block truncate font-mono text-[10.5px] text-faint">
                    {e.hint}
                  </span>
                ) : null}
              </span>
            </button>
          ),
        )}
      </div>
    </div>
  );
}
