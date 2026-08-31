import { useEffect, useState } from "react";
import { Drawer } from "@/design/Drawer";
import { Button } from "@/design/Button";
import { Field, Select, SwitchRow, TextField } from "@/design/fields";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";
import { useConnections } from "@/store/connections";
import {
  DEFAULT_PORT,
  type Connection,
  type ConnectionInput,
  type Protocol,
  type RdpQuality,
  type RdpResolution,
  type SshAuthMethod,
  type SshKeyInfo,
} from "@shared/types";

interface FormState {
  name: string;
  protocol: Protocol;
  host: string;
  port: string;
  username: string;
  domain: string;
  groupId: string;
  tagsText: string;
  favorite: boolean;
  password: string;
  resolution: string;
  multiMonitor: boolean;
  redirectDrives: boolean;
  redirectClipboard: boolean;
  quality: RdpQuality;
  authMethod: SshAuthMethod;
  keyPath: string;
  passphrase: string;
  /** Chave escolhida nesta edição — só então o main relê o arquivo. */
  keyChanged: boolean;
}

function resolutionToKey(res: RdpResolution): string {
  if (res === "fit" || res === "fullscreen") return res;
  return `${res.w}x${res.h}`;
}

function keyToResolution(key: string): RdpResolution {
  if (key === "fit" || key === "fullscreen") return key;
  const [w, h] = key.split("x").map(Number);
  return { w, h };
}

/**
 * Erro vindo do main chega embrulhado ("Error invoking remote method ...: Error: X").
 * Mostrar só a última mensagem — é a que o handler escreveu para o usuário.
 */
function ipcMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const tail = raw.split("Error: ").pop()?.trim();
  return tail || "Não foi possível salvar a conexão.";
}

function seed(editing: Connection | null): FormState {
  const proto = editing?.protocol ?? "rdp";
  return {
    name: editing?.name ?? "",
    protocol: proto,
    host: editing?.host ?? "",
    port: String(editing?.port ?? DEFAULT_PORT[proto]),
    username: editing?.username ?? "",
    domain: editing?.domain ?? "",
    groupId: editing?.groupId ?? "",
    tagsText: (editing?.tags ?? []).join(", "),
    favorite: editing?.favorite ?? false,
    password: "",
    resolution: resolutionToKey(editing?.rdp?.resolution ?? "fit"),
    multiMonitor: editing?.rdp?.multiMonitor ?? false,
    redirectDrives: editing?.rdp?.redirectDrives ?? false,
    redirectClipboard: editing?.rdp?.redirectClipboard ?? true,
    quality: editing?.rdp?.quality ?? "auto",
    authMethod: editing?.ssh?.authMethod ?? "password",
    keyPath: editing?.ssh?.privateKeyPath ?? "",
    passphrase: "",
    keyChanged: false,
  };
}

export function ConnectionForm({
  open,
  onClose,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  editing: Connection | null;
}): JSX.Element {
  const groups = useConnections((s) => s.groups);
  const save = useConnections((s) => s.save);
  const [f, setF] = useState<FormState>(() => seed(editing));
  const [saving, setSaving] = useState(false);
  const [keys, setKeys] = useState<SshKeyInfo[]>([]);

  useEffect(() => {
    if (open) setF(seed(editing));
  }, [open, editing]);

  // Chaves de ~/.ssh. Lista só metadados; o conteúdo nunca chega ao renderer.
  useEffect(() => {
    if (!open || f.protocol !== "ssh") return;
    void ipc.ssh
      .listKeys()
      .then(setKeys)
      .catch(() => setKeys([]));
  }, [open, f.protocol]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]): void =>
    setF((prev) => ({ ...prev, [key]: value }));

  const changeProtocol = (protocol: Protocol): void => {
    setF((prev) => {
      const wasOtherDefault = prev.port === String(DEFAULT_PORT[prev.protocol]);
      return {
        ...prev,
        protocol,
        port: wasOtherDefault ? String(DEFAULT_PORT[protocol]) : prev.port,
      };
    });
  };

  const isKeyAuth = f.protocol === "ssh" && f.authMethod === "key";

  const pickKey = async (): Promise<void> => {
    try {
      const info = await ipc.ssh.pickKey();
      if (!info) return;
      setKeys((prev) =>
        prev.some((k) => k.path === info.path) ? prev : [...prev, info],
      );
      setF((prev) => ({
        ...prev,
        keyPath: info.path,
        keyChanged: true,
      }));
    } catch (err) {
      toast.error(ipcMessage(err));
    }
  };

  const submit = async (): Promise<void> => {
    if (!f.name.trim() || !f.host.trim()) {
      toast.error("Informe ao menos um nome e um host.");
      return;
    }
    if (isKeyAuth && !f.keyPath) {
      toast.error("Selecione a chave privada.");
      return;
    }
    const input: ConnectionInput = {
      id: editing?.id,
      name: f.name.trim(),
      protocol: f.protocol,
      host: f.host.trim(),
      port: Number(f.port) || DEFAULT_PORT[f.protocol],
      username: f.username.trim() || undefined,
      domain: f.protocol === "rdp" ? f.domain.trim() || undefined : undefined,
      groupId: f.groupId || undefined,
      tags: f.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      favorite: f.favorite,
      credentialRef: editing?.credentialRef,
      rdp:
        f.protocol === "rdp"
          ? {
              resolution: keyToResolution(f.resolution),
              multiMonitor: f.multiMonitor,
              redirectDrives: f.redirectDrives,
              redirectClipboard: f.redirectClipboard,
              quality: f.quality,
            }
          : undefined,
      ssh:
        f.protocol === "ssh"
          ? {
              authMethod: f.authMethod,
              keepAliveSeconds: editing?.ssh?.keepAliveSeconds ?? 30,
              privateKeyPath: isKeyAuth ? f.keyPath || undefined : undefined,
            }
          : undefined,
    };

    // Remove quebras de linha que entram por colagem (o cliente ssh do Windows as
    // ignora, mas o ssh2 as trata como parte da senha). Espaços são preservados.
    const secret = f.password.replace(/[\r\n]/g, "") || undefined;

    // Chave só é relida quando o usuário troca de arquivo ou informa passphrase —
    // reimportar sem passphrase quebraria uma chave cifrada já salva.
    const reimportKey = isKeyAuth && (f.keyChanged || Boolean(f.passphrase));

    setSaving(true);
    try {
      await save({
        connection: input,
        secret: isKeyAuth ? undefined : secret,
        keyPath: reimportKey ? f.keyPath : undefined,
        passphrase: reimportKey ? f.passphrase || undefined : undefined,
      });
      toast.ok(editing ? "Conexão atualizada." : "Conexão criada.");
      onClose();
    } catch (err) {
      toast.error(ipcMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? "Editar conexão" : "Nova conexão"}
      subtitle={editing ? `${editing.host}:${editing.port}` : "RDP ou SSH"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            onClick={() => void submit()}
            disabled={saving}
          >
            {saving ? "Salvando…" : editing ? "Salvar" : "Criar conexão"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Protocolo como segmento */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1">
          {(["rdp", "ssh"] as Protocol[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => changeProtocol(p)}
              className={`h-9 rounded-lg text-[13px] font-medium transition-colors ${
                f.protocol === p
                  ? "bg-accent text-accent-fg"
                  : "text-muted hover:bg-elevated hover:text-fg"
              }`}
            >
              {p.toUpperCase()}
            </button>
          ))}
        </div>

        <Field label="Nome">
          <TextField
            autoFocus
            value={f.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Ex.: Servidor de produção"
          />
        </Field>

        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Host / IP">
            <TextField
              mono
              value={f.host}
              onChange={(e) => set("host", e.target.value)}
              placeholder="10.0.0.5 ou srv.exemplo.com"
            />
          </Field>
          <Field label="Porta">
            <TextField
              mono
              className="w-24"
              value={f.port}
              onChange={(e) =>
                set("port", e.target.value.replace(/[^\d]/g, ""))
              }
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Usuário">
            <TextField
              value={f.username}
              onChange={(e) => set("username", e.target.value)}
              placeholder="administrator"
            />
          </Field>
          {f.protocol === "rdp" ? (
            <Field label="Domínio">
              <TextField
                value={f.domain}
                onChange={(e) => set("domain", e.target.value)}
                placeholder="(opcional)"
              />
            </Field>
          ) : (
            <Field label="Autenticação">
              <Select
                value={f.authMethod}
                onChange={(e) =>
                  set("authMethod", e.target.value as SshAuthMethod)
                }
              >
                <option value="password">Senha</option>
                <option value="key">Chave privada</option>
                <option value="agent">Agente SSH</option>
              </Select>
            </Field>
          )}
        </div>

        {isKeyAuth ? (
          <>
            <Field
              label="Chave privada"
              hint="Chaves de ~/.ssh. O conteúdo é lido e guardado cifrado (DPAPI) — o arquivo original continua onde está."
            >
              <div className="flex gap-2">
                <Select
                  value={f.keyPath}
                  onChange={(e) =>
                    setF((prev) => ({
                      ...prev,
                      keyPath: e.target.value,
                      keyChanged: true,
                    }))
                  }
                >
                  <option value="">Selecione uma chave…</option>
                  {keys.map((k) => (
                    <option key={k.path} value={k.path}>
                      {k.name}
                      {k.type ? ` · ${k.type}` : ""}
                      {k.encrypted ? " · com passphrase" : ""}
                    </option>
                  ))}
                  {f.keyPath && !keys.some((k) => k.path === f.keyPath) ? (
                    <option value={f.keyPath}>{f.keyPath}</option>
                  ) : null}
                </Select>
                <Button size="sm" className="h-10 shrink-0" onClick={pickKey}>
                  Procurar…
                </Button>
              </div>
            </Field>

            <Field
              label="Passphrase da chave"
              hint={
                editing?.credentialRef && !f.keyChanged
                  ? "Deixe em branco para manter a chave e a passphrase atuais."
                  : "Só se a chave for protegida por passphrase."
              }
            >
              <TextField
                type="password"
                value={f.passphrase}
                onChange={(e) => set("passphrase", e.target.value)}
                placeholder="(vazio para chave sem passphrase)"
                autoComplete="new-password"
              />
            </Field>
          </>
        ) : (
          <Field
            label="Senha"
            hint={
              editing?.credentialRef
                ? "Deixe em branco para manter a senha atual. Guardada cifrada (DPAPI)."
                : "Guardada cifrada com DPAPI. Nunca em texto plano."
            }
          >
            <TextField
              type="password"
              value={f.password}
              onChange={(e) => set("password", e.target.value)}
              placeholder={
                editing?.credentialRef
                  ? "•••••••• (mantém a atual)"
                  : "Senha da conexão"
              }
              autoComplete="new-password"
            />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Grupo">
            <Select
              value={f.groupId}
              onChange={(e) => set("groupId", e.target.value)}
            >
              <option value="">Sem grupo</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tags" hint="separadas por vírgula">
            <TextField
              value={f.tagsText}
              onChange={(e) => set("tagsText", e.target.value)}
              placeholder="prod, web, brasil"
            />
          </Field>
        </div>

        {f.protocol === "rdp" ? (
          <section className="flex flex-col gap-2 rounded-xl border border-border bg-bg/40 p-4">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">
              Opções de RDP
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Resolução">
                <Select
                  value={f.resolution}
                  onChange={(e) => set("resolution", e.target.value)}
                >
                  <option value="fit">Ajustar à janela</option>
                  <option value="fullscreen">Tela cheia</option>
                  <option value="1920x1080">1920 × 1080</option>
                  <option value="2560x1440">2560 × 1440</option>
                  <option value="1366x768">1366 × 768</option>
                </Select>
              </Field>
              <Field label="Qualidade">
                <Select
                  value={f.quality}
                  onChange={(e) => set("quality", e.target.value as RdpQuality)}
                >
                  <option value="auto">Automática</option>
                  <option value="high">Alta</option>
                  <option value="medium">Média</option>
                  <option value="low">Baixa (rede lenta)</option>
                </Select>
              </Field>
            </div>
            <div className="mt-1 flex flex-col divide-y divide-border/70">
              <SwitchRow
                label="Multi-monitor"
                checked={f.multiMonitor}
                onChange={(v) => set("multiMonitor", v)}
              />
              <SwitchRow
                label="Redirecionar discos locais"
                hint="acessa seus arquivos dentro da sessão"
                checked={f.redirectDrives}
                onChange={(v) => set("redirectDrives", v)}
              />
              <SwitchRow
                label="Compartilhar área de transferência"
                checked={f.redirectClipboard}
                onChange={(v) => set("redirectClipboard", v)}
              />
            </div>
          </section>
        ) : null}

        <SwitchRow
          label="Marcar como favorita"
          checked={f.favorite}
          onChange={(v) => set("favorite", v)}
        />
      </div>
    </Drawer>
  );
}
