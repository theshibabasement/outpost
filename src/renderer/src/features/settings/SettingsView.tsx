import { useEffect, useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  LockOpen,
  KeyRound,
} from "lucide-react";
import type { VaultStatus } from "@shared/types";
import { ipc } from "@/lib/ipc";
import { Button } from "@/design/Button";
import { Field, TextField } from "@/design/fields";
import { toast } from "@/design/toast";
import { Logomark } from "@/design/Logomark";
import { ProfilesSection } from "./ProfilesSection";
import { IdentitiesSection } from "./IdentitiesSection";
import { KnownHostsSection } from "./KnownHostsSection";
import { DataSection } from "./DataSection";

export function SettingsView(): JSX.Element {
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [pwd, setPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);

  const refresh = async (): Promise<void> => {
    setStatus(await ipc.vault.status());
  };

  useEffect(() => {
    void refresh();
  }, []);

  const reset = (): void => {
    setPwd("");
    setConfirm("");
    setChanging(false);
  };

  const setMaster = async (): Promise<void> => {
    if (pwd.length < 4) {
      toast.error("Use ao menos 4 caracteres.");
      return;
    }
    if (pwd !== confirm) {
      toast.error("As senhas não conferem.");
      return;
    }
    setBusy(true);
    try {
      await ipc.vault.setMaster(pwd);
      toast.ok("Senha-mestra definida.");
      reset();
      await refresh();
    } catch {
      toast.error("Não foi possível definir a senha-mestra.");
    } finally {
      setBusy(false);
    }
  };

  const unlock = async (): Promise<void> => {
    setBusy(true);
    try {
      await ipc.vault.unlock(pwd);
      toast.ok("Cofre desbloqueado.");
      reset();
      await refresh();
    } catch {
      toast.error("Senha-mestra incorreta.");
    } finally {
      setBusy(false);
    }
  };

  const lock = async (): Promise<void> => {
    await ipc.vault.lock();
    await refresh();
    toast.info("Cofre bloqueado.");
  };

  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <h1 className="font-display text-[20px] font-semibold tracking-tight text-fg">
        Configurações
      </h1>
      <p className="mt-1 text-[13px] text-muted">
        Cofre, identidades, perfis de terminal, hosts conhecidos, importação e
        backup.
      </p>

      {/* Cofre */}
      <section className="mt-6 rounded-xl border border-border bg-panel p-5 shadow-panel">
        <div className="flex items-center gap-2">
          <KeyRound size={16} className="text-accent" />
          <h2 className="text-[14px] font-semibold text-fg">
            Cofre de credenciais
          </h2>
        </div>

        {status ? (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px]">
            <StatusItem
              ok={status.available}
              label={
                status.available ? "DPAPI disponível" : "DPAPI indisponível"
              }
            />
            <StatusItem
              ok={status.hasMaster}
              neutral={!status.hasMaster}
              label={
                status.hasMaster ? "Senha-mestra definida" : "Sem senha-mestra"
              }
            />
            {status.hasMaster ? (
              <span
                className={`inline-flex items-center gap-1.5 ${status.locked ? "text-danger" : "text-ok"}`}
              >
                {status.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                {status.locked ? "Bloqueado" : "Desbloqueado"}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 border-t border-border pt-4">
          {/* Sem senha-mestra (ou trocando) */}
          {status && (!status.hasMaster || changing) ? (
            <div className="flex flex-col gap-3">
              <p className="text-[12.5px] leading-relaxed text-muted">
                A senha-mestra adiciona uma camada extra (AES-256) sobre o
                DPAPI. É opcional — sem ela, as senhas já ficam cifradas pelo
                DPAPI do Windows. Se esquecê-la, os segredos não poderão ser
                recuperados. Com senha-mestra, o cofre se bloqueia sozinho ao
                travar o Windows, ao suspender ou após 15 min sem uso.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Nova senha-mestra">
                  <TextField
                    type="password"
                    value={pwd}
                    onChange={(e) => setPwd(e.target.value)}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Confirmar">
                  <TextField
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                  />
                </Field>
              </div>
              <div className="flex justify-end gap-2">
                {changing ? (
                  <Button variant="ghost" onClick={reset}>
                    Cancelar
                  </Button>
                ) : null}
                <Button
                  variant="primary"
                  onClick={() => void setMaster()}
                  disabled={busy}
                >
                  {busy ? "Salvando…" : "Definir senha-mestra"}
                </Button>
              </div>
            </div>
          ) : null}

          {/* Com senha-mestra, bloqueado */}
          {status && status.hasMaster && status.locked && !changing ? (
            <div className="flex items-end gap-3">
              <Field label="Senha-mestra">
                <TextField
                  type="password"
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void unlock();
                  }}
                  autoComplete="off"
                />
              </Field>
              <Button
                variant="primary"
                onClick={() => void unlock()}
                disabled={busy}
              >
                <LockOpen size={15} /> Desbloquear
              </Button>
            </div>
          ) : null}

          {/* Com senha-mestra, desbloqueado */}
          {status && status.hasMaster && !status.locked && !changing ? (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => void lock()}>
                <Lock size={15} /> Bloquear cofre
              </Button>
              <Button variant="ghost" onClick={() => setChanging(true)}>
                Trocar senha-mestra
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <IdentitiesSection />
      <ProfilesSection />
      <KnownHostsSection />
      <DataSection />

      {/* Sobre */}
      <section className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-panel p-5">
        <Logomark size={28} className="text-accent" />
        <div>
          <p className="font-display text-[14px] font-semibold text-fg">
            Outpost
          </p>
          <p className="text-[12px] text-muted">
            Hub de acesso remoto · v{__APP_VERSION__} · RDP · SSH · SFTP
          </p>
        </div>
      </section>
    </div>
  );
}

function StatusItem({
  ok,
  neutral,
  label,
}: {
  ok: boolean;
  neutral?: boolean;
  label: string;
}): JSX.Element {
  const tone = neutral ? "text-faint" : ok ? "text-ok" : "text-danger";
  return (
    <span className={`inline-flex items-center gap-1.5 ${tone}`}>
      {ok && !neutral ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
      {label}
    </span>
  );
}
