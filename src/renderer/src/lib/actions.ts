import type { Connection } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { toast } from "@/design/toast";
import { useConnections } from "@/store/connections";
import { useTerminal } from "@/store/terminal";
import { useUi } from "@/store/ui";

/** Conecta: RDP abre o mstsc; SSH abre uma aba de terminal. */
export async function connectTo(c: Connection): Promise<void> {
  if (c.protocol === "rdp") {
    try {
      await ipc.rdp.connect(c.id);
      toast.ok(
        c.rdp?.viaSshConnectionId
          ? `Abrindo “${c.name}” pelo túnel SSH…`
          : `Abrindo “${c.name}” no Cliente de Área de Trabalho Remota…`,
      );
      void useConnections.getState().load();
    } catch (err) {
      toast.error(ipcMessage(err, "Não foi possível iniciar a conexão RDP."));
    }
    return;
  }
  useTerminal.getState().openSsh(c);
  useUi.getState().setView("terminal");
}

export async function connectById(id: string): Promise<void> {
  const st = useConnections.getState();
  if (!st.loaded) await st.load();
  const c = useConnections.getState().connections.find((x) => x.id === id);
  if (c) await connectTo(c);
}
