import { createWriteStream, promises as fs, type WriteStream } from "node:fs";
import { join } from "node:path";

/** Remove sequências ANSI (cores, cursor) para o log ficar legível em texto. */
export function stripAnsi(s: string): string {
  return s
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "") // OSC (título etc.)
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "") // CSI
    .replace(/\x1b[@-Z\\-_]/g, "") // escapes de 2 bytes
    .replace(/\r(?!\n)/g, "");
}

function safeName(s: string): string {
  return s.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_").slice(0, 60) || "sessao";
}

/**
 * Grava a saída de sessões de terminal em arquivos .log (auditoria). O IPC chama
 * `write` para cada pedaço recebido; sem log ativo para o id, é no-op.
 */
export class SessionLogger {
  private streams = new Map<string, WriteStream>();

  constructor(private readonly dir: string) {}

  get folder(): string {
    return this.dir;
  }

  async start(id: string, title: string): Promise<string> {
    this.stop(id);
    await fs.mkdir(this.dir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const path = join(this.dir, `${ts}_${safeName(title)}.log`);
    const ws = createWriteStream(path, { flags: "a", encoding: "utf8" });
    ws.write(`# Outpost — ${title} — ${new Date().toString()}\n`);
    this.streams.set(id, ws);
    return path;
  }

  write(id: string, chunk: string): void {
    this.streams.get(id)?.write(stripAnsi(chunk));
  }

  stop(id: string): void {
    const ws = this.streams.get(id);
    if (!ws) return;
    this.streams.delete(id);
    ws.end();
  }

  stopAll(): void {
    for (const id of [...this.streams.keys()]) this.stop(id);
  }
}
