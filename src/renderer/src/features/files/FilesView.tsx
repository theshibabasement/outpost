import { useEffect } from "react";
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { useFiles, type Transfer } from "@/store/files";
import { useConnections } from "@/store/connections";
import { useUi } from "@/store/ui";
import { FilePane } from "./FilePane";
import { formatSize } from "./paths";

export function FilesView(): JSX.Element {
  const initLocal = useFiles((s) => s.initLocal);
  const transfers = useFiles((s) => s.transfers);
  const connsLoaded = useConnections((s) => s.loaded);
  const loadConns = useConnections((s) => s.load);

  const pendingPath = useUi((s) => s.filesLocalPath);

  useEffect(() => {
    // Caminho pedido por outra tela (ex.: \\host\C$ do “Abrir em Arquivos”).
    if (pendingPath) {
      useUi.getState().openLocalPathInFiles(null);
      void useFiles.getState().navLocal(pendingPath);
    } else {
      void initLocal();
    }
    if (!connsLoaded) void loadConns();
  }, [initLocal, connsLoaded, loadConns, pendingPath]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <FilePane side="local" />
        </div>
        <div className="w-px shrink-0 bg-border" />
        <div className="min-w-0 flex-1">
          <FilePane side="remote" />
        </div>
      </div>
      {transfers.length > 0 ? (
        <div className="shrink-0 border-t border-border bg-panel px-4 py-2">
          <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
            {transfers.map((t) => (
              <TransferRow key={t.id} transfer={t} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TransferRow({ transfer: t }: { transfer: Transfer }): JSX.Element {
  const pct =
    t.total > 0
      ? Math.min(100, Math.round((t.transferred / t.total) * 100))
      : 0;
  return (
    <div className="flex items-center gap-3 text-[11.5px]">
      <span className="shrink-0 text-faint">
        {t.direction === "upload" ? (
          <ArrowRight size={13} />
        ) : (
          <ArrowLeft size={13} />
        )}
      </span>
      <span className="w-40 shrink-0 truncate text-muted">{t.name}</span>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-elevated">
        <div
          className={`h-full rounded-full ${t.status === "error" ? "bg-danger" : "bg-accent"}`}
          style={{ width: `${t.status === "done" ? 100 : pct}%` }}
        />
      </div>
      <span className="w-24 shrink-0 text-right tabular-nums text-faint">
        {t.status === "done" ? (
          <span className="inline-flex items-center gap-1 text-ok">
            <CheckCircle2 size={12} /> concluído
          </span>
        ) : t.status === "error" ? (
          <span className="inline-flex items-center gap-1 text-danger">
            <AlertTriangle size={12} /> erro
          </span>
        ) : (
          `${formatSize(t.transferred)} / ${formatSize(t.total)}`
        )}
      </span>
    </div>
  );
}
