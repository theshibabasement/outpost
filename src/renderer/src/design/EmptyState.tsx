import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <div className="grid h-full place-items-center p-8">
      <div className="flex max-w-sm flex-col items-center text-center">
        <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-border bg-panel2 text-muted shadow-panel">
          <Icon size={24} strokeWidth={1.75} />
        </div>
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          {description}
        </p>
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  );
}
