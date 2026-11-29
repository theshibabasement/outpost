import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2, UserRound } from "lucide-react";
import type { Identity, IdentityKind, SshKeyInfo } from "@shared/types";
import { Button, IconButton } from "@/design/Button";
import { Confirm } from "@/design/Confirm";
import { Drawer } from "@/design/Drawer";
import { Field, Select, TextField } from "@/design/fields";
import { ListRow, Section } from "@/design/Section";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { useLibrary } from "@/store/library";
import { useConnections } from "@/store/connections";

export function IdentitiesSection(): JSX.Element {
  const identities = useLibrary((s) => s.identities);
  const reload = useLibrary((s) => s.reloadIdentities);
  const connections = useConnections((s) => s.connections);
  const [editing, setEditing] = useState<Identity | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<Identity | null>(null);

  const usage = (id: string): number =>
    connections.filter((c) => c.identityId === id).length;

  const remove = async (): Promise<void> => {
    if (!deleting) return;
    await ipc.identities.delete(deleting.id);
    await reload();
    await useConnections.getState().load();
    setDeleting(null);
  };

  return (
    <Section
      icon={UserRound}
      title="Identidades"
      description="Credenciais nomeadas que várias conexões compartilham. Trocou a senha do domínio? Atualize aqui, uma vez só."
      action={
        <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
          <Plus size={14} /> Nova identidade
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        {identities.length === 0 ? (
          <p className="text-[12.5px] text-faint">Nenhuma identidade ainda.</p>
        ) : (
          identities.map((i) => (
            <ListRow
              key={i.id}
              actions={
                <>
                  <IconButton label="Editar" onClick={() => setEditing(i)}>
                    <Pencil size={13} />
                  </IconButton>
                  <IconButton label="Excluir" onClick={() => setDeleting(i)}>
                    <Trash2 size={13} />
                  </IconButton>
                </>
              }
            >
              <p className="truncate text-[13px] text-fg">{i.name}</p>
              <p className="truncate font-mono text-[11.5px] text-faint">
                {i.domain ? `${i.domain}\\` : ""}
                {i.username} · {i.kind === "key" ? "chave privada" : "senha"} ·{" "}
                {usage(i.id)} conexão(ões)
              </p>
            </ListRow>
          ))
        )}
      </div>
      <IdentityForm
        open={editing !== undefined}
        editing={editing ?? undefined}
        onClose={() => setEditing(undefined)}
        onSaved={() => void reload()}
      />
      <Confirm
        open={Boolean(deleting)}
        title="Excluir identidade"
        message={`Remover “${deleting?.name}”? As ${deleting ? usage(deleting.id) : 0} conexões que a usam voltam a usar as próprias credenciais.`}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </Section>
  );
}

function IdentityForm({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing?: Identity;
  onClose: () => void;
  onSaved: () => void;
}): JSX.Element {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [domain, setDomain] = useState("");
  const [kind, setKind] = useState<IdentityKind>("password");
  const [password, setPassword] = useState("");
  const [keyPath, setKeyPath] = useState("");
  const [keyChanged, setKeyChanged] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [keys, setKeys] = useState<SshKeyInfo[]>([]);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setUsername(editing?.username ?? "");
    setDomain(editing?.domain ?? "");
    setKind(editing?.kind ?? "password");
    setPassword("");
    setKeyPath(editing?.keyPath ?? "");
    setKeyChanged(false);
    setPassphrase("");
    void ipc.ssh.listKeys().then(setKeys).catch(() => setKeys([]));
  }, [open, editing]);

  const pickKey = async (): Promise<void> => {
    try {
      const info = await ipc.ssh.pickKey();
      if (!info) return;
      setKeys((prev) => (prev.some((k) => k.path === info.path) ? prev : [...prev, info]));
      setKeyPath(info.path);
      setKeyChanged(true);
    } catch (err) {
      toast.error(ipcMessage(err));
    }
  };

  const submit = async (): Promise<void> => {
    if (!name.trim() || !username.trim()) {
      toast.error("Informe nome e usuário.");
      return;
    }
    if (kind === "key" && !keyPath) {
      toast.error("Selecione a chave privada.");
      return;
    }
    const reimport = kind === "key" && (keyChanged || Boolean(passphrase));
    try {
      await ipc.identities.save({
        identity: {
          id: editing?.id,
          name: name.trim(),
          username: username.trim(),
          domain: domain.trim() || undefined,
          kind,
          credentialRef: editing?.credentialRef,
          keyPath: kind === "key" ? keyPath : undefined,
        },
        secret: kind === "password" ? password.replace(/[\r\n]/g, "") || undefined : undefined,
        keyPath: reimport ? keyPath : undefined,
        passphrase: reimport ? passphrase || undefined : undefined,
      });
      onSaved();
      onClose();
      toast.ok("Identidade salva.");
    } catch (err) {
      toast.error(ipcMessage(err));
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editing ? "Editar identidade" : "Nova identidade"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void submit()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome">
          <TextField
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Admin do domínio"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Usuário">
            <TextField value={username} onChange={(e) => setUsername(e.target.value)} />
          </Field>
          <Field label="Domínio" hint="só RDP/Windows">
            <TextField
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="(opcional)"
            />
          </Field>
        </div>
        <Field label="Tipo">
          <Select value={kind} onChange={(e) => setKind(e.target.value as IdentityKind)}>
            <option value="password">Senha</option>
            <option value="key">Chave privada (SSH)</option>
          </Select>
        </Field>
        {kind === "password" ? (
          <Field
            label="Senha"
            hint={editing?.credentialRef ? "Deixe em branco para manter a atual." : "Guardada cifrada (DPAPI)."}
          >
            <TextField
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
        ) : (
          <>
            <Field label="Chave privada">
              <div className="flex gap-2">
                <Select
                  value={keyPath}
                  onChange={(e) => {
                    setKeyPath(e.target.value);
                    setKeyChanged(true);
                  }}
                >
                  <option value="">Selecione uma chave…</option>
                  {keys.map((k) => (
                    <option key={k.path} value={k.path}>
                      {k.name}
                      {k.type ? ` · ${k.type}` : ""}
                    </option>
                  ))}
                  {keyPath && !keys.some((k) => k.path === keyPath) ? (
                    <option value={keyPath}>{keyPath}</option>
                  ) : null}
                </Select>
                <Button size="sm" className="h-10 shrink-0" onClick={() => void pickKey()}>
                  Procurar…
                </Button>
              </div>
            </Field>
            <Field label="Passphrase" hint="Só se a chave for protegida.">
              <TextField
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
          </>
        )}
      </div>
    </Drawer>
  );
}
