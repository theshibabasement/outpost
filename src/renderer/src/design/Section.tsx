import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Cartão de seção usado na tela de Configurações. */
export function Section({
  icon: Icon,
  title,
  description,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="mt-4 rounded-xl border border-border bg-panel p-5 shadow-panel">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Icon size={16} className="text-accent" />
            <h2 className="text-[14px] font-semibold text-fg">{title}</h2>
          </div>
          {description ? (
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              {description}
            </p>
          ) : null}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Linha de lista dentro de uma Section. */
export function ListRow({
  children,
  actions,
}: {
  children: ReactNode;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="group flex items-center gap-3 rounded-lg border border-border bg-bg/50 px-3 py-2">
      <div className="min-w-0 flex-1">{children}</div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-1 opacity-60 transition-opacity group-hover:opacity-100">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
