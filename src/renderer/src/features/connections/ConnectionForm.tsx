import { useEffect, useState } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { IconButton } from "@/design/Button";
import { useLibrary } from "@/store/library";
import { ipcMessage } from "@/lib/errors";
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
  type TunnelSpec,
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
  identityId: string;
  notes: string;
  macAddress: string;
  // RDP
  drivesText: string;
  admin: boolean;
  viaSshConnectionId: string;
  smbShare: string;
  // SSH
  jumpConnectionId: string;
  proxyCommand: string;
  autoReconnect: boolean;
  startDir: string;
  startupText: string;
  tunnels: TunnelSpec[];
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
    identityId: editing?.identityId ?? "",
    notes: editing?.notes ?? "",
    macAddress: editing?.macAddress ?? "",
    drivesText: (editing?.rdp?.drives ?? []).join(", "),
    admin: editing?.rdp?.admin ?? false,
    viaSshConnectionId: editing?.rdp?.viaSshConnectionId ?? "",
    smbShare: editing?.rdp?.smbShare ?? "",
    jumpConnectionId: editing?.ssh?.jumpConnectionId ?? "",
    proxyCommand: editing?.ssh?.proxyCommand ?? "",
    autoReconnect: editing?.ssh?.autoReconnect ?? false,
    startDir: editing?.ssh?.startDir ?? "",
    startupText: (editing?.ssh?.startupCommands ?? []).join("\n"),
    tunnels: editing?.ssh?.tunnels ?? [],
  };
}

function Collapsible({
  title,
  summary,
  children,
  defaultOpen,
}: {
  title: string;
  summary?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  return (
    <section className="rounded-xl border border-border bg-bg/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <ChevronRight
          size={14}
          className={`text-faint transition-transform ${open ? "rotate-90" : ""}`}
        />
        <span className="text-[12px] font-semibold uppercase tracking-wide text-faint">
          {title}
        </span>
        {summary && !open ? (
          <span className="ml-auto truncate text-[11.5px] text-faint">{summary}</span>
        ) : null}
      </button>
      {open ? <div className="flex flex-col gap-3 px-4 pb-4">{children}</div> : null}
    </section>
  );
}

const textareaCls =
  "w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-[12.5px] text-fg placeholder:text-faint focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20";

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
  const connections = useConnections((s) => s.connections);
  const identities = useLibrary((s) => s.identities);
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

  const identity = identities.find((i) => i.id === f.identityId);
  const isKeyAuth = !identity && f.protocol === "ssh" && f.authMethod === "key";
  const usesSecret =
    !identity && !(f.protocol === "ssh" && (f.authMethod === "agent" || f.authMethod === "tailscale"));
  const sshTargets = connections.filter(
    (c) => c.protocol === "ssh" && c.id !== editing?.id,
  );

  const setTunnel = (i: number, patch: Partial<TunnelSpec>): void =>
    setF((prev) => ({
      ...prev,
      tunnels: prev.tunnels.map((t, j) => (j === i ? { ...t, ...patch } : t)),
    }));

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
      identityId: f.identityId || undefined,
      notes: f.notes.trim() || undefined,
      macAddress: f.macAddress.trim() || undefined,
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
              drives: f.redirectDrives
                ? f.drivesText
                    .split(/[,;\s]+/)
                    .map((d) => d.trim())
                    .filter(Boolean)
                : undefined,
              admin: f.admin || undefined,
              viaSshConnectionId: f.viaSshConnectionId || undefined,
              smbShare: f.smbShare.trim() || undefined,
            }
          : undefined,
      ssh:
        f.protocol === "ssh"
          ? {
              authMethod: f.authMethod,
              keepAliveSeconds: editing?.ssh?.keepAliveSeconds ?? 30,
              privateKeyPath: isKeyAuth ? f.keyPath || undefined : undefined,
              jumpConnectionId: f.jumpConnectionId || undefined,
              proxyCommand:
                !f.jumpConnectionId && f.proxyCommand.trim()
                  ? f.proxyCommand.trim()
                  : undefined,
              autoReconnect: f.autoReconnect || undefined,
              startDir: f.startDir.trim() || undefined,
              startupCommands: f.startupText.split(/\r?\n/).filter((l) => l.trim()).length
                ? f.startupText.split(/\r?\n/).filter((l) => l.trim())
                : undefined,
              tunnels: f.tunnels.length ? f.tunnels : undefined,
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
        secret: usesSecret && !isKeyAuth ? secret : undefined,
        keyPath: reimportKey ? f.keyPath : undefined,
        passphrase: reimportKey ? f.passphrase || undefined : undefined,
      });
      toast.ok(editing ? "Conexão atualizada." : "Conexão criada.");
      onClose();
    } catch (err) {
      toast.error(ipcMessage(err, "Não foi possível salvar a conexão."));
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

        <Field
          label="Credencial"
          hint={
            identity
              ? `Usuário e ${identity.kind === "key" ? "chave" : "senha"} vêm da identidade “${identity.name}”. Gerencie em Configurações.`
              : "Use uma identidade para compartilhar a mesma credencial entre várias conexões."
          }
        >
          <Select
            value={f.identityId}
            onChange={(e) => set("identityId", e.target.value)}
          >
            <option value="">Própria desta conexão</option>
            {identities.map((i) => (
              <option key={i.id} value={i.id}>
                Identidade: {i.name} ({i.domain ? `${i.domain}\\` : ""}
                {i.username})
              </option>
            ))}
          </Select>
        </Field>

        {identity ? null : (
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
                <option value="tailscale">Tailscale SSH (sem senha)</option>
              </Select>
            </Field>
          )}
        </div>
        )}

        {f.protocol === "ssh" && f.authMethod === "tailscale" && !identity ? (
          <p className="-mt-2 text-[11.5px] leading-snug text-faint">
            O tailnet autoriza o acesso pelas ACLs do Tailscale (precisa de
            “tailscale up --ssh” no servidor). Use o nome MagicDNS ou o IP 100.x
            como host.
          </p>
        ) : null}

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
        ) : !usesSecret ? null : (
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
                hint="aparecem como \\tsclient\C dentro da sessão"
                checked={f.redirectDrives}
                onChange={(v) => set("redirectDrives", v)}
              />
              {f.redirectDrives ? (
                <div className="py-2">
                  <Field label="Quais discos" hint="Ex.: C:, D: — vazio = todos.">
                    <TextField
                      mono
                      value={f.drivesText}
                      onChange={(e) => set("drivesText", e.target.value)}
                      placeholder="todos"
                    />
                  </Field>
                </div>
              ) : null}
              <SwitchRow
                label="Compartilhar área de transferência"
                hint="inclui copiar e colar arquivos entre o Explorer e a sessão"
                checked={f.redirectClipboard}
                onChange={(v) => set("redirectClipboard", v)}
              />
              <SwitchRow
                label="Sessão administrativa (/admin)"
                checked={f.admin}
                onChange={(v) => set("admin", v)}
              />
            </div>
          </section>
        ) : null}

        {f.protocol === "rdp" ? (
          <Collapsible
            title="Acesso e arquivos"
            summary={
              f.viaSshConnectionId
                ? "via túnel SSH"
                : f.smbShare
                  ? `\\\\host\\${f.smbShare}`
                  : undefined
            }
          >
            <Field
              label="Conectar através de SSH"
              hint="Abre um túnel pela conexão SSH escolhida e o mstsc conecta em 127.0.0.1 — útil quando só o bastião alcança a rede do servidor."
            >
              <Select
                value={f.viaSshConnectionId}
                onChange={(e) => set("viaSshConnectionId", e.target.value)}
              >
                <option value="">Direto (sem túnel)</option>
                {sshTargets.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.host}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Compartilhamento para “Abrir no Explorer”"
              hint="Padrão C$ (exige conta administradora; com conta local pode precisar de LocalAccountTokenFilterPolicy=1 no servidor). Requer a porta 445 alcançável — rede local, VPN ou Tailscale."
            >
              <TextField
                mono
                value={f.smbShare}
                onChange={(e) => set("smbShare", e.target.value)}
                placeholder="C$"
              />
            </Field>
          </Collapsible>
        ) : (
          <>
            <Collapsible
              title="Rota"
              summary={
                f.jumpConnectionId
                  ? `via ${sshTargets.find((c) => c.id === f.jumpConnectionId)?.name ?? "bastião"}`
                  : f.proxyCommand
                    ? "ProxyCommand"
                    : "direta"
              }
            >
              <Field
                label="Bastião (ProxyJump)"
                hint="Conecta primeiro nesta conexão SSH e chega ao host por dentro dela."
              >
                <Select
                  value={f.jumpConnectionId}
                  onChange={(e) => set("jumpConnectionId", e.target.value)}
                >
                  <option value="">Nenhum</option>
                  {sshTargets.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.host}
                    </option>
                  ))}
                </Select>
              </Field>
              {f.jumpConnectionId ? null : (
                <Field
                  label="ProxyCommand"
                  hint="O stdin/stdout do comando vira a conexão. %h host, %p porta, %r usuário. Ex.: coder ssh --stdio meu-workspace · gcloud compute start-iap-tunnel vm 22 --listen-on-stdin --zone=us-east1-b"
                >
                  <TextField
                    mono
                    value={f.proxyCommand}
                    onChange={(e) => set("proxyCommand", e.target.value)}
                    placeholder="(opcional)"
                  />
                </Field>
              )}
            </Collapsible>

            <Collapsible
              title="Ao abrir"
              summary={
                [f.startDir && "pasta", f.startupText.trim() && "comandos", f.autoReconnect && "reconecta"]
                  .filter(Boolean)
                  .join(" · ") || undefined
              }
            >
              <Field label="Pasta remota inicial">
                <TextField
                  mono
                  value={f.startDir}
                  onChange={(e) => set("startDir", e.target.value)}
                  placeholder="/srv/app"
                />
              </Field>
              <Field label="Comandos iniciais" hint="Um por linha. Para variações, crie perfis SSH em Configurações.">
                <textarea
                  value={f.startupText}
                  onChange={(e) => set("startupText", e.target.value)}
                  rows={3}
                  spellCheck={false}
                  placeholder={"sudo -i\ndocker ps"}
                  className={textareaCls}
                />
              </Field>
              <SwitchRow
                label="Reconectar automaticamente"
                hint="até 3 tentativas quando a sessão cai"
                checked={f.autoReconnect}
                onChange={(v) => set("autoReconnect", v)}
              />
            </Collapsible>

            <Collapsible
              title="Túneis"
              summary={f.tunnels.length ? `${f.tunnels.length} configurado(s)` : undefined}
            >
              {f.tunnels.map((t, i) => (
                <div
                  key={t.id}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-bg/60 p-3"
                >
                  <div className="flex items-center gap-2">
                    <Select
                      value={t.kind}
                      onChange={(e) =>
                        setTunnel(i, { kind: e.target.value as TunnelSpec["kind"] })
                      }
                      className="h-9 w-40"
                    >
                      <option value="local">Local (-L)</option>
                      <option value="dynamic">SOCKS5 (-D)</option>
                    </Select>
                    <TextField
                      value={t.name ?? ""}
                      onChange={(e) => setTunnel(i, { name: e.target.value || undefined })}
                      placeholder="Nome (opcional)"
                      className="h-9"
                    />
                    <IconButton
                      label="Remover túnel"
                      onClick={() =>
                        setF((prev) => ({
                          ...prev,
                          tunnels: prev.tunnels.filter((_, j) => j !== i),
                        }))
                      }
                    >
                      <Trash2 size={13} />
                    </IconButton>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[12px] text-faint">
                    127.0.0.1:
                    <TextField
                      mono
                      value={String(t.localPort || "")}
                      onChange={(e) =>
                        setTunnel(i, { localPort: Number(e.target.value.replace(/\D/g, "")) || 0 })
                      }
                      placeholder="auto"
                      className="h-9 w-20"
                    />
                    {t.kind === "local" ? (
                      <>
                        →
                        <TextField
                          mono
                          value={t.remoteHost ?? ""}
                          onChange={(e) => setTunnel(i, { remoteHost: e.target.value })}
                          placeholder="localhost"
                          className="h-9"
                        />
                        :
                        <TextField
                          mono
                          value={String(t.remotePort ?? "")}
                          onChange={(e) =>
                            setTunnel(i, {
                              remotePort: Number(e.target.value.replace(/\D/g, "")) || undefined,
                            })
                          }
                          placeholder="5432"
                          className="h-9 w-20"
                        />
                      </>
                    ) : (
                      <span>→ proxy SOCKS5</span>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-[12px] text-muted">
                    <input
                      type="checkbox"
                      className="accent-accent"
                      checked={Boolean(t.autoStart)}
                      onChange={(e) => setTunnel(i, { autoStart: e.target.checked || undefined })}
                    />
                    Abrir junto com o terminal desta conexão
                  </label>
                </div>
              ))}
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setF((prev) => ({
                    ...prev,
                    tunnels: [
                      ...prev.tunnels,
                      {
                        id: crypto.randomUUID(),
                        kind: "local",
                        localPort: 0,
                        remoteHost: "localhost",
                      },
                    ],
                  }))
                }
              >
                <Plus size={14} /> Adicionar túnel
              </Button>
            </Collapsible>
          </>
        )}

        <Collapsible
          title="Extras"
          summary={[f.macAddress && "Wake-on-LAN", f.notes.trim() && "notas"].filter(Boolean).join(" · ") || undefined}
        >
          <Field label="Endereço MAC" hint="Habilita “Ligar (Wake-on-LAN)” no menu da conexão. Funciona na mesma rede local.">
            <TextField
              mono
              value={f.macAddress}
              onChange={(e) => set("macAddress", e.target.value)}
              placeholder="AA:BB:CC:DD:EE:FF"
            />
          </Field>
          <Field label="Notas" hint="Runbook, contatos, portas — o que for útil na hora de acessar.">
            <textarea
              value={f.notes}
              onChange={(e) => set("notes", e.target.value)}
              rows={4}
              className={textareaCls.replace("font-mono ", "")}
            />
          </Field>
        </Collapsible>

        <SwitchRow
          label="Marcar como favorita"
          checked={f.favorite}
          onChange={(v) => set("favorite", v)}
        />
      </div>
    </Drawer>
  );
}
