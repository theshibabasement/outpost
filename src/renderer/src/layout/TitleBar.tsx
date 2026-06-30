import { useState, type ReactNode } from "react";
import { Minus, Square, X, Copy } from "lucide-react";
import { ipc } from "@/lib/ipc";

function ControlButton({
  onClick,
  label,
  danger,
  children,
}: {
  onClick: () => void;
  label: string;
  danger?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`app-no-drag grid h-full w-12 place-items-center text-muted transition-colors hover:text-fg ${
        danger ? "hover:bg-danger hover:text-white" : "hover:bg-elevated"
      }`}
    >
      {children}
    </button>
  );
}

export function TitleBar(): JSX.Element {
  const [maximized, setMaximized] = useState(false);

  return (
    <header className="app-drag flex h-10 shrink-0 items-center justify-between border-b border-border bg-panel/80 backdrop-blur">
      <div className="flex items-center gap-2 pl-3">
        <div className="grid h-5 w-5 place-items-center rounded-md bg-accent/15 text-[10px] font-bold text-accent">
          O
        </div>
        <span className="font-display text-[14px] font-semibold tracking-tight text-fg">
          Outpost
        </span>
        <span className="text-[11px] text-faint">acesso remoto</span>
      </div>

      <div className="flex h-full items-center">
        <ControlButton
          label="Minimizar"
          onClick={() => void ipc.window.minimize()}
        >
          <Minus size={15} />
        </ControlButton>
        <ControlButton
          label="Maximizar"
          onClick={async () => setMaximized(await ipc.window.toggleMaximize())}
        >
          {maximized ? <Copy size={12} /> : <Square size={12} />}
        </ControlButton>
        <ControlButton
          label="Fechar"
          danger
          onClick={() => void ipc.window.close()}
        >
          <X size={16} />
        </ControlButton>
      </div>
    </header>
  );
}
