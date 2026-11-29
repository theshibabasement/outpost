import { Client, type ClientChannel, type ConnectConfig } from "ssh2";
import type { ChildProcess } from "node:child_process";
import type {
  Connection,
  HostKeyDecision,
  HostKeyPrompt,
} from "@shared/types";
import type { ConnectionStore } from "./ConnectionStore";
import type { CredentialVault } from "./CredentialVault";
import { resolveConnection } from "./credentials";
import { fingerprintOf, keyTypeOf, type HostKeyStore } from "./knownHosts";
import { expandProxyCommand, spawnProxy } from "./proxyCommand";
import { buildSshConfig } from "./sshConfig";

export type AskHostKey = (
  prompt: Omit<HostKeyPrompt, "requestId">,
) => Promise<HostKeyDecision>;

export interface ConnectorDeps {
  store: ConnectionStore;
  vault: CredentialVault;
  hostKeys: HostKeyStore;
  askHostKey: AskHostKey;
}

/** Limite da cadeia de bastiões — evita loop quando A pula por B e B por A. */
const MAX_JUMP_DEPTH = 4;

class HostKeyRejected extends Error {}

function forwardOut(
  client: Client,
  host: string,
  port: number,
): Promise<ClientChannel> {
  return new Promise((resolve, reject) => {
    client.forwardOut("127.0.0.1", 0, host, port, (err, ch) =>
      err ? reject(err) : resolve(ch),
    );
  });
}

/** Traduz os erros mais comuns do ssh2 para algo acionável. */
export function friendlySshError(err: Error, c: Connection): Error {
  const msg = err.message;
  const code = (err as NodeJS.ErrnoException).code;
  if (code === "ECONNREFUSED")
    return new Error(`Conexão recusada em ${c.host}:${c.port}.`);
  if (code === "ENOTFOUND")
    return new Error(`Host não encontrado: ${c.host}.`);
  if (code === "ETIMEDOUT" || /Timed out while waiting for handshake/.test(msg))
    return new Error(`Tempo esgotado ao conectar em ${c.host}:${c.port}.`);
  if (/All configured authentication methods failed/.test(msg))
    return new Error(
      "Autenticação recusada pelo servidor (usuário, senha ou chave incorretos).",
    );
  return err;
}

/**
 * Ponto único de conexão SSH. Terminal, SFTP e túneis passam por aqui, então todos
 * herdam: verificação de host key, identidades, bastião (ProxyJump), ProxyCommand e
 * Tailscale SSH. Devolve um Client pronto; quem chama é dono de `end()`.
 */
export class SshConnector {
  constructor(private readonly deps: ConnectorDeps) {}

  async connect(input: Connection, depth = 0): Promise<Client> {
    if (depth > MAX_JUMP_DEPTH) {
      throw new Error("Cadeia de bastiões longa demais (ou circular).");
    }
    const { conn, secret, passphrase } = await resolveConnection(
      input,
      this.deps.store,
      this.deps.vault,
    );
    const cfg: ConnectConfig = buildSshConfig(conn, secret, passphrase);

    let jump: Client | undefined;
    let proxy: ChildProcess | undefined;
    let proxyErr: (() => string) | undefined;

    const jumpId = conn.ssh?.jumpConnectionId;
    if (jumpId) {
      const jc = this.deps.store.getConnection(jumpId);
      if (!jc || jc.protocol !== "ssh") {
        throw new Error("Bastião configurado não existe mais ou não é SSH.");
      }
      jump = await this.connect(jc, depth + 1);
      try {
        cfg.sock = await forwardOut(jump, conn.host, conn.port);
      } catch (err) {
        jump.end();
        throw new Error(
          `O bastião “${jc.name}” não alcançou ${conn.host}:${conn.port}: ${(err as Error).message}`,
        );
      }
    } else if (conn.ssh?.proxyCommand?.trim()) {
      const p = spawnProxy(expandProxyCommand(conn.ssh.proxyCommand, conn));
      cfg.sock = p.sock;
      proxy = p.child;
      proxyErr = p.stderr;
    }

    let hostRejected = false;
    cfg.hostVerifier = (key: Buffer, verify: (ok: boolean) => void) => {
      this.verifyHost(conn.host, conn.port, key).then(
        (ok) => {
          hostRejected = !ok;
          verify(ok);
        },
        () => {
          hostRejected = true;
          verify(false);
        },
      );
    };

    return new Promise<Client>((resolve, reject) => {
      const client = new Client();
      let ready = false;
      const cleanup = (): void => {
        jump?.end();
        if (proxy && proxy.exitCode === null) proxy.kill();
      };

      client.on("ready", () => {
        ready = true;
        resolve(client);
      });
      // Servidores PAM pedem keyboard-interactive em vez de "password": cada prompt
      // recebe o segredo (o caso típico é um único prompt de senha).
      client.on(
        "keyboard-interactive",
        (_name, _instr, _lang, prompts, finish) => {
          finish(prompts.map(() => secret ?? ""));
        },
      );
      client.on("error", (err: Error) => {
        if (ready) return; // depois de pronto, quem usa o client trata
        cleanup();
        if (hostRejected) {
          reject(
            new HostKeyRejected(
              "Conexão cancelada: a chave do servidor não foi confirmada.",
            ),
          );
          return;
        }
        const tail = proxyErr?.();
        reject(
          tail
            ? new Error(`ProxyCommand falhou: ${tail}`)
            : friendlySshError(err, conn),
        );
      });
      client.on("close", cleanup);

      try {
        client.connect(cfg);
      } catch (err) {
        cleanup();
        reject(err as Error);
      }
    });
  }

  private async verifyHost(
    host: string,
    port: number,
    key: Buffer,
  ): Promise<boolean> {
    const store = this.deps.hostKeys;
    const result = store.check(host, port, key);
    if (result.status === "match") return true;

    const decision = await this.deps.askHostKey({
      host,
      port,
      keyType: keyTypeOf(key),
      fingerprint: fingerprintOf(key),
      status: result.status,
      knownFingerprint:
        result.status === "changed" ? result.knownFingerprint : undefined,
    });
    if (decision === "accept-save") {
      await store.add(host, port, key);
      return true;
    }
    return decision === "accept-once";
  }
}
