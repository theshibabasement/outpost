import { homedir } from "node:os";
import type { IPty } from "node-pty";

export interface PtyHandlers {
  onData: (chunk: string) => void;
  onExit: () => void;
}

type NodePty = typeof import("node-pty");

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
    shell: string,
    cols: number,
    rows: number,
    handlers: PtyHandlers,
  ): void {
    if (!this.mod) {
      throw new Error(this.loadError ?? "Terminal local indisponível");
    }
    const p = this.mod.spawn(shell, [], {
      name: "xterm-256color",
      cols,
      rows,
      cwd: homedir(),
      env: process.env as Record<string, string>,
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
