import { FolderTree } from "lucide-react";
import { EmptyState } from "@/design/EmptyState";

export function FilesView(): JSX.Element {
  return (
    <EmptyState
      icon={FolderTree}
      title="Arquivos"
      description="Gerenciador de arquivos com painel duplo (local ⇄ remoto) via SFTP e SMB. Disponível a partir da Fase 4."
    />
  );
}
