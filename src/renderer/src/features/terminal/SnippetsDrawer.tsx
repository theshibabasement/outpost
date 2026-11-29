import { useState } from "react";
import { Pencil, Play, Plus, Trash2 } from "lucide-react";
import type { Snippet } from "@shared/types";
import { Drawer } from "@/design/Drawer";
import { Button, IconButton } from "@/design/Button";
import { Field, TextField } from "@/design/fields";
import { toast } from "@/design/toast";
import { ipc } from "@/lib/ipc";
import { ipcMessage } from "@/lib/errors";
import { useLibrary } from "@/store/library";
import { useTerminal, writeToTab } from "@/store/terminal";
import { fillSnippet, snippetVars } from "./snippetVars";

interface Editing {
  id?: string;
  name: string;
  command: string;
  description: string;
}

/**
 * Comandos salvos. "Enviar" digita na aba ativa — ou em todas, com o broadcast
 * ligado. `{{var}}` vira campo preenchido antes de enviar.
 */
export function SnippetsDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}): JSX.Element {
  const snippets = useLibrary((s) => s.snippets);
  const reload = useLibrary((s) => s.reloadSnippets);
  const broadcast = useTerminal((s) => s.broadcast);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [filling, setFilling] = useState<{ s: Snippet; values: Record<string, string> } | null>(
    null,
  );
  const [runEnter, setRunEnter] = useState(true);

  const send = async (s: Snippet, values: Record<string, string> = {}): Promise<void> => {
    const st = useTerminal.getState();
    const targets = st.broadcast
      ? st.tabs
      : st.tabs.filter((t) => t.id === st.activeId);
    const open = targets.filter((t) => t.status === "open");
    if (!open.length) {
      toast.error("Nenhum terminal aberto para receber o comando.");
      return;
    }
    const text = fillSnippet(s.command, values) + (runEnter ? "\r" : "");
    await Promise.all(open.map((t) => writeToTab(t, text, ipc)));
    toast.ok(
      open.length > 1 ? `Enviado para ${open.length} terminais.` : "Comando enviado.",
    );
  };

  const run = (s: Snippet): void => {
    const vars = snippetVars(s.command);
    if (vars.length) {
      setFilling({ s, values: Object.fromEntries(vars.map((v) => [v, ""])) });
      return;
    }
    void send(s);
  };

  const save = async (): Promise<void> => {
    if (!editing) return;
    if (!editing.name.trim() || !editing.command.trim()) {
      toast.error("Informe nome e comando.");
      return;
    }
    try {
      await ipc.snippets.save({
        id: editing.id,
        name: editing.name.trim(),
        command: editing.command,
        description: editing.description.trim() || undefined,
      });
      await reload();
      setEditing(null);
    } catch (err) {
      toast.error(ipcMessage(err));
    }
  };

  const remove = async (s: Snippet): Promise<void> => {
    await ipc.snippets.delete(s.id);
    await reload();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Snippets"
      subtitle={
        broadcast
          ? "Broadcast ligado: envia para todas as abas abertas"
          : "Envia para a aba ativa"
      }
      footer={
        editing ? (
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void save()}>
              Salvar snippet
            </Button>
          </>
        ) : filling ? (
          <>
            <Button variant="ghost" onClick={() => setFilling(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                void send(filling.s, filling.values);
                setFilling(null);
              }}
            >
              <Play size={14} /> Enviar
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            onClick={() => setEditing({ name: "", command: "", description: "" })}
          >
            <Plus size={14} /> Novo snippet
          </Button>
        )
      }
    >
      {editing ? (
        <div className="flex flex-col gap-4">
          <Field label="Nome">
            <TextField
              autoFocus
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="Ex.: Logs do serviço"
            />
          </Field>
          <Field
            label="Comando"
            hint="Use {{nome}} para pedir um valor na hora. Várias linhas = vários comandos."
          >
            <textarea
              value={editing.command}
              onChange={(e) => setEditing({ ...editing, command: e.target.value })}
              rows={5}
              spellCheck={false}
              placeholder="journalctl -u {{servico}} -n 200 -f"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 font-mono text-[12.5px] text-fg placeholder:text-faint focus:border-accent/70 focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </Field>
          <Field label="Descrição">
            <TextField
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="(opcional)"
            />
          </Field>
        </div>
      ) : filling ? (
        <div className="flex flex-col gap-4">
          <p className="font-mono text-[12px] text-muted">{filling.s.command}</p>
          {Object.keys(filling.values).map((k, i) => (
            <Field key={k} label={k}>
              <TextField
                autoFocus={i === 0}
                mono
                value={filling.values[k]}
                onChange={(e) =>
                  setFilling({
                    ...filling,
                    values: { ...filling.values, [k]: e.target.value },
                  })
                }
              />
            </Field>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <label className="mb-2 flex items-center gap-2 text-[12px] text-muted">
            <input
              type="checkbox"
              checked={runEnter}
              onChange={(e) => setRunEnter(e.target.checked)}
              className="accent-accent"
            />
            Pressionar Enter depois de enviar
          </label>
          {snippets.length === 0 ? (
            <p className="text-[13px] text-faint">
              Nenhum snippet ainda. Salve comandos que você repete em vários servidores.
            </p>
          ) : (
            snippets.map((s) => (
              <div
                key={s.id}
                className="group flex items-center gap-2 rounded-lg border border-border bg-bg/50 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-fg">{s.name}</p>
                  <p className="truncate font-mono text-[11.5px] text-faint">
                    {s.description || s.command}
                  </p>
                </div>
                <IconButton
                  label="Editar"
                  className="opacity-0 group-hover:opacity-100"
                  onClick={() =>
                    setEditing({
                      id: s.id,
                      name: s.name,
                      command: s.command,
                      description: s.description ?? "",
                    })
                  }
                >
                  <Pencil size={13} />
                </IconButton>
                <IconButton
                  label="Excluir"
                  className="opacity-0 group-hover:opacity-100"
                  onClick={() => void remove(s)}
                >
                  <Trash2 size={13} />
                </IconButton>
                <Button size="sm" variant="secondary" onClick={() => run(s)}>
                  <Play size={13} /> Enviar
                </Button>
              </div>
            ))
          )}
        </div>
      )}
    </Drawer>
  );
}
