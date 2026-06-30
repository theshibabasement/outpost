import { Button } from "./Button";

export function Confirm({
  open,
  title,
  message,
  confirmLabel = "Excluir",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element | null {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[55] grid place-items-center p-6">
      <div className="absolute inset-0 bg-bg/70" onClick={onCancel} />
      <div
        role="alertdialog"
        aria-label={title}
        className="rise relative w-full max-w-sm rounded-xl border border-border bg-panel p-5 shadow-panel"
      >
        <h3 className="font-display text-[15px] font-semibold tracking-tight text-fg">
          {title}
        </h3>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          {message}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
