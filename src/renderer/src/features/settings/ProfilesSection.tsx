import { useEffect, useState } from "react";
import { Pencil, Play, Plus, SquareTerminal, Star, Trash2 } from "lucide-react";
import type { DetectedShell, TerminalProfile, ProfileKind } from "@shared/types";
import { Button, IconButton } from "@/design/Button";
import { Drawer } from "@/design/Drawer";
import { Field, Select, SwitchRow, TextField } from "@/design/fields";
import { ListRow, Section } from "@/design/Section";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { useLibrary } from "@/store/library";
import { useConnections } from "@/store/connections";
import { openProfile } from "@/features/terminal/TerminalView";

const COLORS = ["", "#f5b942", "#4ade80", "#60a5fa", "#f472b6", "#f87171", "#a78bfa"];

interface FormState {
  id?: string;
  name: string;
  kind: ProfileKind;
  connectionId: string;
  shell: string;
  argsText: string;
  cwd: string;
  envText: string;
  startupText: string;
  color: string;
  isDefault: boolean;
}

/** Divide argumentos respeitando aspas: `-d "Ubuntu 22"` -> ["-d", "Ubuntu 22"]. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(/"([^"]*)"|(\S+)/g)) out.push(m[1] ?? m[2]);
  return out;
}

function joinArgs(a?: string[]): string {
  return (a ?? []).map((x) => (/\s/.test(x) ? `"${x}"` : x)).join(" ");
}

function parseEnv(text: string): Record<string, string> | undefined {
  const env: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) env[line.slice(0, i).trim()] = line.slice(i + 1);
  }
  return Object.keys(env).length ? env : undefined;
}

function lines(text: string): string[] | undefined {
  const l = text.split(/\r?\n/).filter((x) => x.trim());
  return l.length ? l : undefined;
}

function seed(p?: TerminalProfile): FormState {
  return {
    id: p?.id,
    name: p?.name ?? "",
    kind: p?.kind ?? "local",
    connectionId: p?.connectionId ?? "",
    shell: p?.shell ?? "",
    argsText: joinArgs(p?.args),
    cwd: p?.cwd ?? "",
    envText: Object.entries(p?.env ?? {})
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
    startupText: (p?.startup ?? []).join("\n"),
    color: p?.color ?? "",
    isDefault: p?.isDefault ?? false,
  };
}

export function ProfilesSection(): JSX.Element {
  const profiles = useLibrary((s) => s.profiles);
  const reload = useLibrary((s) => s.reloadProfiles);
  const [editing, setEditing] = useState<TerminalProfile | null | undefined>(undefined);

  const remove = async (p: TerminalProfile): Promise<void> => {
    await ipc.profiles.delete(p.id);
    await reload();
    toast.ok(`Perfil “${p.name}” excluído.`);
  };

  return (
    <Section
      icon={SquareTerminal}
      title="Perfis de terminal"
      description="Abra um terminal local (PowerShell, cmd, WSL, Git Bash…) ou SSH já numa pasta, com variáveis e comandos iniciais. O perfil padrão é o que o “+” da barra de abas abre."
      action={
        <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
          <Plus size={14} /> Novo perfil
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        {profiles.length === 0 ? (
          <p className="text-[12.5px] text-faint">Nenhum perfil ainda.</p>
        ) : (
          profiles.map((p) => (
            <ListRow
              key={p.id}
              actions={
                <>
                  <IconButton label="Abrir" onClick={() => openProfile(p)}>
                    <Play size={13} />
                  </IconButton>
                  <IconButton label="Editar" onClick={() => setEditing(p)}>
                    <Pencil size={13} />
                  </IconButton>
                  <IconButton label="Excluir" onClick={() => void remove(p)}>
                    <Trash2 size={13} />
                  </IconButton>
                </>
              }
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full bg-faint"
                  style={p.color ? { background: p.color } : undefined}
                />
                <p className="truncate text-[13px] text-fg">{p.name}</p>
                {p.isDefault ? (
                  <Star size={12} className="fill-accent text-accent" aria-label="Padrão" />
                ) : null}
                <span className="rounded bg-elevated px-1.5 text-[10.5px] uppercase text-muted">
                  {p.kind === "ssh" ? "SSH" : "Local"}
                </span>
              </div>
              <p className="truncate font-mono text-[11.5px] text-faint">
                {p.kind === "local" ? p.shell || "powershell.exe" : "conexão SSH"}
                {p.cwd ? ` · ${p.cwd}` : ""}
                {p.startup?.length ? ` · ${p.startup.length} comando(s)` : ""}
              </p>
            </ListRow>
          ))
        )}
      </div>
      <ProfileForm
        open={editing !== undefined}
        editing={editing ?? undefined}
        onClose={() => setEditing(undefined)}
        onSaved={() => void reload()}
      />
    </Section>
  );
}

function ProfileForm({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing?: TerminalProfile;
  onClose: () => void;
  onSaved: () => void;
}): JSX.Element {
  const connections = useConnections((s) => s.connections);
  const [f, setF] = useState<FormState>(() => seed(editing));
  const [shells, setShells] = useState<DetectedShell[]>([]);

  useEffect(() => {
    if (!open) return;
    setF(seed(editing));
    void ipc.profiles
      .detectShells()
      .then(setShells)
      .catch(() => setShells([]));
  }, [open, editing]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]): void =>
    setF((p) => ({ ...p, [k]: v }));

  const pickShell = (key: string): void => {
    const sh = shells.find((s) => `${s.shell} ${joinArgs(s.args)}` === key);
    if (!sh) return;
    setF((p) => ({
      ...p,
      shell: sh.shell,
      argsText: joinArgs(sh.args),
      name: p.name || sh.name,
    }));
  };

  const sshConns = connections.filter((c) => c.protocol === "ssh");

  const submit = async (): Promise<void> => {
    if (!f.name.trim()) {
      toast.error("Dê um nome ao perfil.");
      return;
    }
    if (f.kind === "ssh" && !f.connectionId) {
      toast.error("Escolha a conexão SSH do perfil.");
      return;
    }
    try {
      await ipc.profiles.save({
        id: f.id,
        name: f.name.trim(),
        kind: f.kind,
        connectionId: f.kind === "ssh" ? f.connectionId : undefined,
        shell: f.kind === "local" ? f.shell.trim() || undefined : undefined,
        args: f.kind === "local" && f.argsText.trim() ? splitArgs(f.argsText) : undefined,
        cwd: f.cwd.trim() || undefined,
        env: f.kind === "local" ? parseEnv(f.envText) : undefined,
        startup: lines(f.startupText),
        color: f.color || undefined,
        isDefault: f.isDefault,
      });
      onSaved();
      onClose();
      toast.ok("Perfil salvo.");
    } catch (err) {
      toast.error(ipcMessage(err));
    }
  };

  const currentShellKey = `${f.shell} ${f.argsText}`;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? "Editar perfil" : "Novo perfil de terminal"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void submit()}>
            Salvar perfil
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1">
          {(["local", "ssh"] as ProfileKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => set("kind", k)}
              className={`h-9 rounded-lg text-[13px] font-medium transition-colors ${
                f.kind === k
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:bg-elevated hover:text-fg"
              }`}
            >
              {k === "local" ? "Local" : "SSH"}
            </button>
          ))}
        </div>

        <Field label="Nome">
          <TextField
            autoFocus
            value={f.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder={f.kind === "local" ? "Ex.: Projeto API (WSL)" : "Ex.: Prod — logs"}
          />
        </Field>

        {f.kind === "local" ? (
          <>
            <Field label="Shell" hint="Detectados nesta máquina; ou informe o caminho abaixo.">
              <Select
                value={shells.some((s) => `${s.shell} ${joinArgs(s.args)}` === currentShellKey) ? currentShellKey : ""}
                onChange={(e) => pickShell(e.target.value)}
              >
                <option value="">Personalizado…</option>
                {shells.map((s) => (
                  <option key={`${s.shell} ${joinArgs(s.args)}`} value={`${s.shell} ${joinArgs(s.args)}`}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-[1fr_1fr] gap-3">
              <Field label="Executável">
                <TextField
                  mono
                  value={f.shell}
                  onChange={(e) => set("shell", e.target.value)}
                  placeholder="powershell.exe"
                />
              </Field>
              <Field label="Argumentos">
                <TextField
                  mono
                  value={f.argsText}
                  onChange={(e) => set("argsText", e.target.value)}
                  placeholder='-d Ubuntu'
                />
              </Field>
            </div>
            <Field label="Pasta inicial" hint="Aceita ~ e %VARIAVEIS%. No WSL use caminho Linux (~/projeto, /srv). Vazio = sua pasta de usuário.">
              <TextField
                mono
                value={f.cwd}
                onChange={(e) => set("cwd", e.target.value)}
                placeholder={"C:\\projetos\\api"}
              />
            </Field>
            <Field label="Variáveis de ambiente" hint="Uma por linha: NOME=valor">
              <textarea
                value={f.envText}
                onChange={(e) => set("envText", e.target.value)}
                rows={3}
                spellCheck={false}
                placeholder="NODE_ENV=development"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-[12.5px] text-fg placeholder:text-faint focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="Conexão SSH">
              <Select value={f.connectionId} onChange={(e) => set("connectionId", e.target.value)}>
                <option value="">Selecione…</option>
                {sshConns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.host}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Pasta remota inicial">
              <TextField
                mono
                value={f.cwd}
                onChange={(e) => set("cwd", e.target.value)}
                placeholder="/srv/app"
              />
            </Field>
          </>
        )}

        <Field label="Comandos ao abrir" hint="Um por linha, executados em ordem.">
          <textarea
            value={f.startupText}
            onChange={(e) => set("startupText", e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder={f.kind === "local" ? "git pull\nnpm run dev" : "sudo -i\ntail -f /var/log/syslog"}
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-[12.5px] text-fg placeholder:text-faint focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
        </Field>

        <Field label="Cor da aba">
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button
                key={c || "none"}
                type="button"
                aria-label={c ? `Cor ${c}` : "Sem cor"}
                onClick={() => set("color", c)}
                className={`h-7 w-7 rounded-full border-2 ${f.color === c ? "border-fg" : "border-transparent"} ${c ? "" : "bg-elevated"}`}
                style={c ? { background: c } : undefined}
              />
            ))}
          </div>
        </Field>

        <SwitchRow
          label="Perfil padrão"
          hint="aberto pelo botão “+” da barra de abas"
          checked={f.isDefault}
          onChange={(v) => set("isDefault", v)}
        />
      </div>
    </Drawer>
  );
}
