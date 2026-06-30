import { SquareTerminal } from "lucide-react";
import { EmptyState } from "@/design/EmptyState";

export function TerminalView(): JSX.Element {
  return (
    <EmptyState
      icon={SquareTerminal}
      title="Terminal"
      description="Abra sessões SSH ou um terminal local (PowerShell/cmd) em abas. Disponível a partir da Fase 3."
    />
  );
}
