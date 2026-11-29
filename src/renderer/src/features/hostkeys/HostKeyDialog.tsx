import { useEffect, useState } from "react";
import { ShieldAlert, ShieldQuestion } from "lucide-react";
import type { HostKeyDecision, HostKeyPrompt } from "@shared/types";
import { Button } from "@/design/Button";
import { ipc } from "@/lib/ipc";

/**
 * Confirmação da chave do servidor SSH (primeiro contato ou troca). Fica montado no
 * AppShell e atende os pedidos do main em fila.
 */
export function HostKeyDialog(): JSX.Element | null {
  const [queue, setQueue] = useState<HostKeyPrompt[]>([]);
  const [confirmChange, setConfirmChange] = useState(false);

  useEffect(() => ipc.hostKeys.onPrompt((p) => setQueue((q) => [...q, p])), []);

  const current = queue[0];
  if (!current) return null;

  const answer = (d: HostKeyDecision): void => {
    void ipc.hostKeys.respond(current.requestId, d);
    setQueue((q) => q.slice(1));
    setConfirmChange(false);
  };

  const changed = current.status === "changed";
  const target = `${current.host}${current.port !== 22 ? `:${current.port}` : ""}`;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-6">
      <div className="absolute inset-0 bg-bg/75" />
      <div
        role="alertdialog"
        aria-label="Confirmar chave do servidor"
        className={`rise relative w-full max-w-lg rounded-xl border bg-panel p-5 shadow-panel ${
          changed ? "border-danger/60" : "border-border"
        }`}
      >
        <div className="flex items-center gap-2">
          {changed ? (
            <ShieldAlert size={18} className="text-danger" />
          ) : (
            <ShieldQuestion size={18} className="text-accent" />
          )}
          <h3 className="font-display text-[15px] font-semibold tracking-tight text-fg">
            {changed ? "A chave do servidor MUDOU" : "Servidor desconhecido"}
          </h3>
        </div>

        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          {changed ? (
            <>
              A chave apresentada por <b className="text-fg">{target}</b> é
              diferente da que você confirmou antes. Pode ser uma reinstalação do
              servidor — ou alguém interceptando a conexão para capturar sua
              senha. Confirme com o responsável antes de continuar.
            </>
          ) : (
            <>
              É a primeira conexão com <b className="text-fg">{target}</b>.
              Confira se a impressão digital abaixo é a do servidor (no servidor:{" "}
              <code className="font-mono text-[12px]">
                ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
              </code>
              ).
            </>
          )}
        </p>

        <dl className="mt-3 rounded-lg border border-border bg-bg/60 p-3 font-mono text-[12px]">
          <dt className="text-faint">{current.keyType} · apresentada agora</dt>
          <dd className="break-all text-fg">{current.fingerprint}</dd>
          {current.knownFingerprint ? (
            <>
              <dt className="mt-2 text-faint">confirmada antes</dt>
              <dd className="break-all text-muted line-through">
                {current.knownFingerprint}
              </dd>
            </>
          ) : null}
        </dl>

        {changed && confirmChange ? (
          <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger">
            Tem certeza? A chave antiga será substituída e esta passará a ser a
            confiável.
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            variant={changed ? "primary" : "ghost"}
            onClick={() => answer("reject")}
          >
            {changed ? "Cancelar conexão" : "Cancelar"}
          </Button>
          {changed ? (
            confirmChange ? (
              <Button variant="danger" onClick={() => answer("accept-save")}>
                Substituir e conectar
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setConfirmChange(true)}>
                Confio na nova chave…
              </Button>
            )
          ) : (
            <>
              <Button variant="secondary" onClick={() => answer("accept-once")}>
                Conectar só desta vez
              </Button>
              <Button variant="primary" onClick={() => answer("accept-save")}>
                Confiar e conectar
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
