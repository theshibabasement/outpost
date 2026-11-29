import type { ConnectConfig } from "ssh2";
import type { Connection } from "@shared/types";

/**
 * Constrói a configuração de conexão do ssh2 a partir de uma conexão e do segredo
 * (senha ou chave privada). Função pura, testável sem rede.
 */
export function buildSshConfig(
  c: Connection,
  secret?: string,
  passphrase?: string,
): ConnectConfig {
  const cfg: ConnectConfig = {
    host: c.host,
    port: c.port,
    username: c.username,
    readyTimeout: 20_000,
    keepaliveInterval: (c.ssh?.keepAliveSeconds ?? 30) * 1000,
  };

  const method = c.ssh?.authMethod ?? "password";
  if (method === "key" && secret) {
    cfg.privateKey = secret;
    if (passphrase) cfg.passphrase = passphrase;
  } else if (method === "tailscale") {
    // Tailscale SSH: a autorização é do tailnet (ACL). Sem senha nem chave, o ssh2
    // oferece apenas o método "none", que é o que o servidor do Tailscale aceita.
  } else if (method === "agent") {
    cfg.agent =
      process.env["SSH_AUTH_SOCK"] ?? "\\\\.\\pipe\\openssh-ssh-agent";
  } else if (secret) {
    cfg.password = secret;
    // Muitos servidores (PAM) só aceitam keyboard-interactive, não "password".
    // O cliente ssh do PowerShell trata isso automaticamente; o ssh2 precisa que
    // habilitemos tryKeyboard e respondamos ao prompt (ver SshService).
    cfg.tryKeyboard = true;
  }

  return cfg;
}
