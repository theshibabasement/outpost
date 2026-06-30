import { Settings } from "lucide-react";
import { EmptyState } from "@/design/EmptyState";

export function SettingsView(): JSX.Element {
  return (
    <EmptyState
      icon={Settings}
      title="Configurações"
      description="Cofre de credenciais, senha-mestra, tema e preferências do aplicativo. Disponível a partir da Fase 1."
    />
  );
}
