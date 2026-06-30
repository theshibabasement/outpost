import { Monitor, SquareTerminal, FolderTree, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useUi, type View } from "@/store/ui";

const NAV: { view: View; label: string; icon: LucideIcon }[] = [
  { view: "connections", label: "Conexões", icon: Monitor },
  { view: "terminal", label: "Terminal", icon: SquareTerminal },
  { view: "files", label: "Arquivos", icon: FolderTree },
  { view: "settings", label: "Config", icon: Settings },
];

export function Sidebar(): JSX.Element {
  const view = useUi((s) => s.view);
  const setView = useUi((s) => s.setView);

  return (
    <nav className="flex w-[68px] shrink-0 flex-col items-center gap-1 border-r border-border bg-panel py-3">
      {NAV.map(({ view: v, label, icon: Icon }) => {
        const active = v === view;
        return (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            aria-current={active ? "page" : undefined}
            className={`group relative flex w-full flex-col items-center gap-1 py-2.5 text-[10px] font-medium transition-colors ${
              active ? "text-fg" : "text-faint hover:text-muted"
            }`}
          >
            <span
              className={`absolute left-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r-full bg-accent transition-opacity ${
                active ? "opacity-100" : "opacity-0"
              }`}
            />
            <span
              className={`grid h-9 w-9 place-items-center rounded-xl transition-colors ${
                active ? "bg-accent/15 text-accent" : "group-hover:bg-elevated"
              }`}
            >
              <Icon size={18} strokeWidth={2} />
            </span>
            {label}
          </button>
        );
      })}
    </nav>
  );
}
