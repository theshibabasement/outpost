import type { Client, ClientChannel } from "ssh2";
import type { Connection } from "@shared/types";
import type { SshConnector } from "./SshConnector";

export interface SshHandlers {
  onData: (chunk: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

interface Session {
  client: Client;
  stream: ClientChannel;
}

export interface SshStartup {
  /** Diretório remoto inicial. */
  cwd?: string;
  /** Comandos enviados ao shell, em ordem, logo após abrir. */
  commands?: string[];
}

/** Aspas simples POSIX: `it's` -> `'it'\''s'`. */
export function shQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Linhas a digitar no shell remoto para o diretório/comandos iniciais. */
export function startupLines(st: SshStartup | undefined): string[] {
  const lines: string[] = [];
  if (st?.cwd?.trim()) lines.push(`cd ${shQuote(st.cwd.trim())}`);
  for (const c of st?.commands ?? []) if (c.trim()) lines.push(c);
  return lines;
}

/**
 * Gerencia sessões SSH. A conexão (host key, bastião, identidade…) é do
 * SshConnector; aqui só se abre o shell PTY e se transmitem os dados pelos
 * callbacks injetados. `open` resolve quando o shell está pronto.
 */
export class SshService {
  private sessions = new Map<string, Session>();

  constructor(private readonly connector: SshConnector) {}

  async open(
    id: string,
    connection: Connection,
    cols: number,
    rows: number,
    handlers: SshHandlers,
    startup?: SshStartup,
  ): Promise<void> {
    const client = await this.connector.connect(connection);
    await new Promise<void>((resolve, reject) => {
      client.shell({ term: "xterm-256color", cols, rows }, (err, stream) => {
        if (err) {
          client.end();
          reject(err);
          return;
        }
        this.sessions.set(id, { client, stream });

        stream.on("data", (d: Buffer) => handlers.onData(d.toString("utf8")));
        stream.stderr.on("data", (d: Buffer) =>
          handlers.onData(d.toString("utf8")),
        );
        stream.on("close", () => {
          this.sessions.delete(id);
          client.end();
          handlers.onClose();
        });
        client.on("error", (e: Error) => handlers.onError(e.message));

        // Digitado no shell (não via exec): funciona em bash, zsh, fish e no
        // PowerShell do OpenSSH do Windows, e o usuário vê o que rodou.
        const lines = startupLines(startup);
        if (lines.length) stream.write(lines.join("\n") + "\n");
        resolve();
      });
    });
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.stream.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    this.sessions.get(id)?.stream.setWindow(rows, cols, 0, 0);
  }

  close(id: string): void {
    const s = this.sessions.get(id);
    if (!s) return;
    this.sessions.delete(id);
    try {
      s.stream.end();
      s.client.end();
    } catch {
      // sessão já encerrada
    }
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id);
  }
}
