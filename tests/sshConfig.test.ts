import { describe, expect, it } from "vitest";
import { buildSshConfig } from "../src/main/services/sshConfig";
import {
  DEFAULT_SSH_OPTIONS,
  type Connection,
  type SshAuthMethod,
} from "../src/shared/types";

function conn(
  authMethod: SshAuthMethod,
  over: Partial<Connection> = {},
): Connection {
  return {
    id: "s1",
    name: "box",
    protocol: "ssh",
    host: "srv.local",
    port: 22,
    username: "root",
    tags: [],
    favorite: false,
    createdAt: "2026-06-30T00:00:00.000Z",
    updatedAt: "2026-06-30T00:00:00.000Z",
    ssh: { ...DEFAULT_SSH_OPTIONS, authMethod },
    ...over,
  };
}

describe("buildSshConfig", () => {
  it("mapeia host, porta, usuário e keepalive", () => {
    const cfg = buildSshConfig(
      conn("password", {
        ssh: { authMethod: "password", keepAliveSeconds: 15 },
      }),
      "x",
    );
    expect(cfg.host).toBe("srv.local");
    expect(cfg.port).toBe(22);
    expect(cfg.username).toBe("root");
    expect(cfg.keepaliveInterval).toBe(15_000);
  });

  it("autenticação por senha habilita keyboard-interactive (PAM)", () => {
    const cfg = buildSshConfig(conn("password"), "segredo");
    expect(cfg.password).toBe("segredo");
    expect(cfg.tryKeyboard).toBe(true);
    expect(cfg.privateKey).toBeUndefined();
  });

  it("autenticação por chave usa o segredo como privateKey", () => {
    const cfg = buildSshConfig(conn("key"), "-----BEGIN KEY-----");
    expect(cfg.privateKey).toBe("-----BEGIN KEY-----");
    expect(cfg.password).toBeUndefined();
  });

  it("chave cifrada leva a passphrase junto", () => {
    const cfg = buildSshConfig(conn("key"), "-----BEGIN KEY-----", "frase");
    expect(cfg.privateKey).toBe("-----BEGIN KEY-----");
    expect(cfg.passphrase).toBe("frase");
  });

  it("senha não vira passphrase", () => {
    const cfg = buildSshConfig(conn("password"), "segredo", "frase");
    expect(cfg.passphrase).toBeUndefined();
  });

  it("autenticação por agente não usa senha nem chave", () => {
    const cfg = buildSshConfig(conn("agent"), "ignorado");
    expect(cfg.agent).toBeTruthy();
    expect(cfg.password).toBeUndefined();
    expect(cfg.privateKey).toBeUndefined();
  });
});
