import type { ConnectConfig } from "ssh2";
import type { Connection } from "@shared/types";

/**
 * Constrói a configuração de conexão do ssh2 a partir de uma conexão e do segredo
 * (senha ou chave privada). Função pura, testável sem rede.
 */
export function buildSshConfig(c: Connection, secret?: string): ConnectConfig {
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
  } else if (method === "agent") {
    cfg.agent =
      process.env["SSH_AUTH_SOCK"] ?? "\\\\.\\pipe\\openssh-ssh-agent";
  } else if (secret) {
    cfg.password = secret;
  }

  return cfg;
}
