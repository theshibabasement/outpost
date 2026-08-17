import { useEffect, useState } from "react";
import { ipc } from "@/lib/ipc";

type BackendState = "checking" | "online" | "offline";

export function StatusBar(): JSX.Element {
  const [backend, setBackend] = useState<BackendState>("checking");

  useEffect(() => {
    let alive = true;
    ipc
      .ping()
      .then((r) => alive && setBackend(r === "pong" ? "online" : "offline"))
      .catch(() => alive && setBackend("offline"));
    return () => {
      alive = false;
    };
  }, []);

  const dot =
    backend === "online"
      ? "bg-ok"
      : backend === "offline"
        ? "bg-danger"
        : "bg-accent animate-pulse";
  const label =
    backend === "online"
      ? "Backend conectado"
      : backend === "offline"
        ? "Backend offline"
        : "Conectando…";

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border bg-panel px-3 text-[11px] text-faint">
      <div className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        <span>{label}</span>
      </div>
      <span className="tabular-nums">Outpost v{__APP_VERSION__}</span>
    </footer>
  );
}
