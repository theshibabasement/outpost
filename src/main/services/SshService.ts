import { Client, type ClientChannel } from "ssh2";
import type { Connection } from "@shared/types";
import { buildSshConfig } from "./sshConfig";

export interface SshHandlers {
  onData: (chunk: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

interface Session {
  client: Client;
  stream: ClientChannel;
}

export interface SshCredentials {
  /** Senha ou conteúdo da chave privada, conforme o método de autenticação. */
  secret?: string;
  /** Passphrase da chave privada, quando ela for cifrada. */
  passphrase?: string;
}

/**
 * Gerencia sessões SSH (ssh2). Cada sessão abre um shell PTY e transmite os dados via
 * callbacks injetados (a camada de IPC os liga ao renderer). `open` resolve quando o
 * shell está pronto e rejeita em falha de conexão/autenticação.
 */
export class SshService {
  private sessions = new Map<string, Session>();

  open(
    id: string,
    connection: Connection,
    creds: SshCredentials,
    cols: number,
    rows: number,
    handlers: SshHandlers,
  ): Promise<void> {
    const { secret, passphrase } = creds;
    return new Promise<void>((resolve, reject) => {
      const client = new Client();
      let ready = false;

      client.on("ready", () => {
        client.shell({ term: "xterm-256color", cols, rows }, (err, stream) => {
          if (err) {
            client.end();
            reject(err);
            return;
          }
          ready = true;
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
          resolve();
        });
      });

      // Servidores PAM costumam exigir keyboard-interactive em vez de "password".
      // Respondemos cada prompt com o segredo (caso típico: um único prompt de senha).
      client.on(
        "keyboard-interactive",
        (_name, _instructions, _lang, _prompts, finish) => {
          finish(secret ? [secret] : []);
        },
      );

      client.on("error", (err: Error) => {
        if (!ready) {
          reject(err);
        } else {
          handlers.onError(err.message);
        }
      });

      try {
        client.connect(buildSshConfig(connection, secret, passphrase));
      } catch (err) {
        reject(err as Error);
      }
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
