import { CheckCircle2, Info, AlertTriangle, X } from "lucide-react";
import { useToasts, type ToastKind } from "./toast";

const ICON: Record<ToastKind, typeof Info> = {
  info: Info,
  ok: CheckCircle2,
  error: AlertTriangle,
};

const TONE: Record<ToastKind, string> = {
  info: "text-muted",
  ok: "text-ok",
  error: "text-danger",
};

export function Toaster(): JSX.Element {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((t) => {
        const Icon = ICON[t.kind];
        return (
          <div
            key={t.id}
            className="rise pointer-events-auto flex items-start gap-3 rounded-xl border border-border bg-elevated px-3.5 py-3 shadow-panel"
          >
            <Icon size={16} className={`mt-0.5 shrink-0 ${TONE[t.kind]}`} />
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-fg">
              {t.message}
            </p>
            <button
              aria-label="Dispensar"
              onClick={() => dismiss(t.id)}
              className="-mr-1 shrink-0 text-faint transition-colors hover:text-fg"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
