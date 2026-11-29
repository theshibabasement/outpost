import { useEffect, useState } from "react";
import { Fingerprint, Trash2 } from "lucide-react";
import type { KnownHost } from "@shared/types";
import { IconButton } from "@/design/Button";
import { ListRow, Section } from "@/design/Section";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";

export function KnownHostsSection(): JSX.Element {
  const [hosts, setHosts] = useState<KnownHost[]>([]);

  const load = async (): Promise<void> => setHosts(await ipc.hostKeys.list());

  useEffect(() => {
    void load();
  }, []);

  const forget = async (h: KnownHost): Promise<void> => {
    await ipc.hostKeys.remove(h.host, h.port);
    await load();
    toast.info(`Chave de ${h.host} esquecida. A próxima conexão vai pedir confirmação.`);
  };

  return (
    <Section
      icon={Fingerprint}
      title="Hosts SSH conhecidos"
      description="Chaves de servidor que você confirmou. Se um servidor foi reinstalado e a chave mudou de verdade, esqueça a antiga aqui. Hosts do seu ~/.ssh/known_hosts também são aceitos (somente leitura)."
    >
      <div className="flex max-h-72 flex-col gap-1.5 overflow-auto">
        {hosts.length === 0 ? (
          <p className="text-[12.5px] text-faint">Nenhum host confirmado pelo Outpost ainda.</p>
        ) : (
          hosts.map((h) => (
            <ListRow
              key={`${h.host}:${h.port}:${h.keyType}`}
              actions={
                <IconButton label="Esquecer" onClick={() => void forget(h)}>
                  <Trash2 size={13} />
                </IconButton>
              }
            >
              <p className="truncate font-mono text-[12.5px] text-fg">
                {h.host}
                {h.port !== 22 ? `:${h.port}` : ""}{" "}
                <span className="text-faint">· {h.keyType}</span>
              </p>
              <p className="truncate font-mono text-[11px] text-faint">{h.fingerprint}</p>
            </ListRow>
          ))
        )}
      </div>
    </Section>
  );
}
