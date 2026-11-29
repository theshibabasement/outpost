import { useState } from "react";
import { DatabaseBackup, Download, FolderOpen, Upload } from "lucide-react";
import type { ImportSource } from "@shared/types";
import { Button } from "@/design/Button";
import { Field, TextField } from "@/design/fields";
import { Section } from "@/design/Section";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { useConnections } from "@/store/connections";
import { useLibrary } from "@/store/library";

const SOURCES: { key: ImportSource; label: string; hint: string }[] = [
  { key: "ssh-config", label: "OpenSSH", hint: "~/.ssh/config" },
  { key: "putty", label: "PuTTY", hint: "sessões salvas" },
  { key: "winscp", label: "WinSCP", hint: "sessões salvas" },
  { key: "mremoteng", label: "mRemoteNG", hint: "confCons.xml" },
];

export function DataSection(): JSX.Element {
  const [busy, setBusy] = useState<string | null>(null);
  const [password, setPassword] = useState("");

  const reloadAll = async (): Promise<void> => {
    await Promise.all([useConnections.getState().load(), useLibrary.getState().load()]);
  };

  const runImport = async (source: ImportSource): Promise<void> => {
    setBusy(source);
    try {
      const r = await ipc.importers.run(source);
      await reloadAll();
      if (r.imported > 0) {
        toast.ok(
          `${r.imported} importada(s)${r.skipped ? `, ${r.skipped} já existiam` : ""}. Informe as senhas ou vincule uma identidade.`,
        );
      } else {
        toast.info(r.skipped ? "Todas as conexões já existiam." : "Nada para importar.");
      }
    } catch (err) {
      toast.error(ipcMessage(err, "Falha ao importar."));
    } finally {
      setBusy(null);
    }
  };

  const exportBackup = async (): Promise<void> => {
    setBusy("export");
    try {
      const r = await ipc.backup.export(password);
      if (r.path) {
        toast.ok(`Backup salvo: ${r.connections} conexões e ${r.secrets} segredos.`);
        setPassword("");
      }
    } catch (err) {
      toast.error(ipcMessage(err, "Falha ao exportar."));
    } finally {
      setBusy(null);
    }
  };

  const importBackup = async (): Promise<void> => {
    setBusy("restore");
    try {
      const r = await ipc.backup.import(password);
      if (r.path) {
        await reloadAll();
        toast.ok(`Restaurado: ${r.connections} conexões e ${r.secrets} segredos.`);
        setPassword("");
      }
    } catch (err) {
      toast.error(ipcMessage(err, "Falha ao restaurar."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      icon={DatabaseBackup}
      title="Importar e backup"
      description="Traga conexões de outras ferramentas (sem senhas — elas não são exportáveis) ou leve tudo, senhas incluídas, para outra máquina num arquivo cifrado."
    >
      <p className="text-[12px] font-medium text-muted">Importar de</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SOURCES.map((s) => (
          <button
            key={s.key}
            disabled={busy !== null}
            onClick={() => void runImport(s.key)}
            className="flex flex-col items-start rounded-lg border border-border bg-bg/50 px-3 py-2 text-left transition-colors hover:border-borderStrong hover:bg-elevated disabled:opacity-50"
          >
            <span className="text-[13px] text-fg">
              {busy === s.key ? "Importando…" : s.label}
            </span>
            <span className="text-[11px] text-faint">{s.hint}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <Field
          label="Senha do backup"
          hint="Mínimo de 8 caracteres. Sem ela o arquivo não abre — nem pelo Outpost."
        >
          <TextField
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy !== null || password.length < 8}
            onClick={() => void exportBackup()}
          >
            <Download size={15} /> Exportar backup
          </Button>
          <Button
            variant="secondary"
            disabled={busy !== null || !password}
            onClick={() => void importBackup()}
          >
            <Upload size={15} /> Restaurar backup
          </Button>
          <Button variant="ghost" onClick={() => void ipc.sessionLog.openFolder()}>
            <FolderOpen size={15} /> Pasta de logs de sessão
          </Button>
        </div>
      </div>
    </Section>
  );
}
