import { Monitor, Plus } from "lucide-react";
import { EmptyState } from "@/design/EmptyState";

export function ConnectionsView(): JSX.Element {
  return (
    <EmptyState
      icon={Monitor}
      title="Nenhuma conexão ainda"
      description="Crie sua primeira conexão RDP ou SSH para começar. Você poderá organizá-las em grupos, marcar favoritas e conectar com um clique."
      action={
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13px] font-semibold text-accent-fg transition-opacity hover:opacity-90"
        >
          <Plus size={16} /> Nova conexão
        </button>
      }
    />
  );
}
