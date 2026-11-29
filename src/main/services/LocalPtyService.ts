import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { IPty } from "node-pty";

export interface PtyHandlers {
  onData: (chunk: string) => void;
  onExit: () => void;
}

type NodePty = typeof import("node-pty");

export interface PtySpawn {
  shell: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  startup?: string[];
}

/**
 * Diretório inicial. No WSL a pasta é do Linux (`~/api`, `/srv`): vai como
 * `wsl --cd <pasta>` e o processo do Windows começa na home do usuário.
 */
export function resolveStart(spec: PtySpawn): { args: string[]; cwd: string } {
  const args = [...(spec.args ?? [])];
  const dir = spec.cwd?.trim();
  if (!dir) return { args, cwd: homedir() };
  const exe = (spec.shell.split(/[\\/]/).pop() ?? "").toLowerCase();
  if (exe === "wsl" || exe === "wsl.exe") {
    if (!args.includes("--cd")) args.push("--cd", dir);
    return { args, cwd: homedir() };
  }
  return { args, cwd: expandHome(dir) };
}

export function expandHome(p: string): string {
  if (p === "~") return homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) return join(homedir(), p.slice(2));
  return p.replace(/%([^%]+)%/g, (m, name: string) => process.env[name] ?? m);
}

/**
 * Terminal local via node-pty (ConPTY no Windows). O módulo nativo é carregado de forma
 * tolerante: se o binário não casar com o ABI do Electron (falta de Build Tools / sem
 * `npm run rebuild`), o serviço fica `available = false` e a UI orienta o usuário —
 * sem derrubar o app.
 */
export class LocalPtyService {
  private mod: NodePty | null = null;
  private loadError: string | null = null;
  private ptys = new Map<string, IPty>();

  constructor() {
    try {
      // require dinâmico: erros de ABI nativo caem aqui em vez de quebrar o main.
      this.mod = require("node-pty") as NodePty;
    } catch (err) {
      this.loadError = (err as Error).message;
    }
  }

  get available(): boolean {
    return this.mod !== null;
  }

  get unavailableReason(): string | null {
    return this.loadError;
  }

  open(
    id: string,
    spec: PtySpawn,
    cols: number,
    rows: number,
    handlers: PtyHandlers,
  ): void {
    if (!this.mod) {
      throw new Error(this.loadError ?? "Terminal local indisponível");
    }
    const { args, cwd } = resolveStart(spec);
    if (!existsSync(cwd)) {
      throw new Error(`Diretório inicial não existe: ${cwd}`);
    }
    const p = this.mod.spawn(spec.shell, args, {
      name: "xterm-256color",
      cols,
      rows,
      cwd,
      env: { ...(process.env as Record<string, string>), ...(spec.env ?? {}) },
      // ConPTY no Electron dispara o helper conpty_console_list_agent, que falha com
      // "AttachConsole failed" (bug conhecido). winpty (já compilado) evita isso.
      useConpty: false,
    });
    this.ptys.set(id, p);
    p.onData((d) => handlers.onData(d));
    p.onExit(() => {
      this.ptys.delete(id);
      handlers.onExit();
    });
    // Comandos iniciais: digitados após o primeiro output (o prompt), senão o
    // shell ainda não leu o terminal e alguns (cmd) descartam a entrada.
    const startup = (spec.startup ?? []).filter((c) => c.trim());
    if (startup.length) {
      let sent = false;
      const send = (): void => {
        if (sent) return;
        sent = true;
        p.write(startup.join("\r") + "\r");
      };
      const sub = p.onData(() => {
        sub.dispose();
        setTimeout(send, 150);
      });
      setTimeout(send, 2000);
    }
  }

  write(id: string, data: string): void {
    this.ptys.get(id)?.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    try {
      this.ptys.get(id)?.resize(cols, rows);
    } catch {
      // dimensões inválidas durante layout — ignorar
    }
  }

  close(id: string): void {
    const p = this.ptys.get(id);
    if (!p) return;
    this.ptys.delete(id);
    try {
      p.kill();
    } catch {
      // processo já encerrado
    }
  }

  closeAll(): void {
    for (const id of [...this.ptys.keys()]) this.close(id);
  }
}
