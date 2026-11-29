import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect as netConnect, type AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Server, utils, type Connection as ServerConn } from "ssh2";
import { ConnectionStore } from "../src/main/services/ConnectionStore";
import { CredentialVault, type Encryptor } from "../src/main/services/CredentialVault";
import { HostKeyStore } from "../src/main/services/knownHosts";
import { SshConnector } from "../src/main/services/SshConnector";
import { TunnelService } from "../src/main/services/TunnelService";
import type { HostKeyDecision, HostKeyPrompt } from "../src/shared/types";

// Integração real: servidor SSH do ssh2 em processo, sem rede externa.

class PlainEncryptor implements Encryptor {
  readonly available = true;
  encrypt(b: Buffer): Buffer {
    return Buffer.from(b);
  }
  decrypt(b: Buffer): Buffer {
    return Buffer.from(b);
  }
}

interface TestServer {
  port: number;
  close: () => Promise<void>;
}

/**
 * Servidor que aceita senha "segredo" (ou "none" quando `allowNone`) e atende
 * direct-tcpip (para testar bastião e túneis) encaminhando para 127.0.0.1.
 */
function startServer(hostKey: string, allowNone = false): Promise<TestServer> {
  const server = new Server({ hostKeys: [hostKey] }, (client: ServerConn) => {
    client.on("authentication", (ctx) => {
      if (ctx.method === "none" && allowNone) return ctx.accept();
      if (ctx.method === "password" && ctx.password === "segredo") return ctx.accept();
      ctx.reject(allowNone ? ["none"] : ["password"]);
    });
    client.on("ready", () => {
      client.on("tcpip", (accept, _reject, info) => {
        const ch = accept();
        const sock = netConnect(info.destPort, "127.0.0.1");
        sock.on("error", () => ch.close());
        ch.pipe(sock).pipe(ch);
      });
    });
    client.on("error", () => undefined);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: (server.address() as AddressInfo).port,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function genKey(): string {
  return utils.generateKeyPairSync("ed25519").private;
}

describe("SshConnector (integração)", { timeout: 30_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), "outpost-conn-"));
  let target: TestServer;
  let bastion: TestServer;
  let tailnet: TestServer;
  let store: ConnectionStore;
  let vault: CredentialVault;
  let hostKeys: HostKeyStore;
  const prompts: HostKeyPrompt[] = [];
  let decision: HostKeyDecision = "accept-save";
  let connector: SshConnector;

  beforeAll(async () => {
    target = await startServer(genKey());
    bastion = await startServer(genKey());
    tailnet = await startServer(genKey(), true);
    store = new ConnectionStore(join(dir, "c.json"));
    vault = new CredentialVault(join(dir, "v.json"), new PlainEncryptor());
    hostKeys = new HostKeyStore(join(dir, "kh.json"), join(dir, "none"));
    await Promise.all([store.load(), vault.load(), hostKeys.load()]);
    await vault.store("pw", "segredo");
    connector = new SshConnector({
      store,
      vault,
      hostKeys,
      askHostKey: async (p) => {
        prompts.push({ ...p, requestId: "x" });
        return decision;
      },
    });
  }, 30_000);

  afterAll(async () => {
    await Promise.all([target.close(), bastion.close(), tailnet.close()]);
  });

  const sshConn = (name: string, port: number, extra: object = {}) =>
    store.saveConnection({
      name,
      protocol: "ssh",
      host: "127.0.0.1",
      port,
      username: "u",
      tags: [],
      favorite: false,
      credentialRef: "pw",
      ssh: { authMethod: "password" },
      ...extra,
    });

  it("pergunta a chave no primeiro contato e não pergunta depois de salva", async () => {
    const c = await sshConn("alvo", target.port);
    const client = await connector.connect(c);
    client.end();
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toMatchObject({ status: "unknown", port: target.port });
    expect(prompts[0].fingerprint).toMatch(/^SHA256:/);

    const again = await connector.connect(c);
    again.end();
    expect(prompts).toHaveLength(1);
  });

  it("recusar a chave cancela a conexão", async () => {
    decision = "reject";
    const other = await sshConn("outro", bastion.port);
    await expect(connector.connect(other)).rejects.toThrow(/não foi confirmada/);
    decision = "accept-save";
  });

  it("detecta troca de chave do host (possível MITM)", async () => {
    const c = await sshConn("troca", target.port);
    // Simula outra chave do mesmo tipo já salva para este host:porta.
    await hostKeys.remove("127.0.0.1", target.port);
    const fake = utils.parseKey(utils.generateKeyPairSync("ed25519").public);
    if (fake instanceof Error) throw fake;
    await hostKeys.add("127.0.0.1", target.port, fake.getPublicSSH());
    prompts.length = 0;
    decision = "reject";
    await expect(connector.connect(c)).rejects.toThrow();
    expect(prompts[0]?.status).toBe("changed");
    expect(prompts[0]?.knownFingerprint).toMatch(/^SHA256:/);
    decision = "accept-save";
  });

  it("conecta pelo bastião (ProxyJump)", async () => {
    const jump = await sshConn("bastiao", bastion.port);
    const behind = await sshConn("atras", target.port, {
      ssh: { authMethod: "password", jumpConnectionId: jump.id },
    });
    const client = await connector.connect(behind);
    client.end();
  });

  it("autentica sem segredo no modo Tailscale SSH", async () => {
    const c = await sshConn("tail", tailnet.port, {
      credentialRef: undefined,
      ssh: { authMethod: "tailscale" },
    });
    const client = await connector.connect(c);
    client.end();
  });

  it("senha errada vira mensagem legível", async () => {
    await vault.store("bad", "errada");
    const c = await sshConn("ruim", target.port, { credentialRef: "bad" });
    await expect(connector.connect(c)).rejects.toThrow(/Autenticação recusada/);
  });

  it("túnel local encaminha TCP pelo SSH", async () => {
    // Destino: um eco TCP local, alcançado "do lado do servidor".
    const { createServer } = await import("node:net");
    const echo = createServer((s) => s.pipe(s));
    await new Promise<void>((r) => echo.listen(0, "127.0.0.1", () => r()));
    const echoPort = (echo.address() as AddressInfo).port;

    const c = await sshConn("tun", target.port, {
      ssh: {
        authMethod: "password",
        tunnels: [{ id: "t1", kind: "local", localPort: 0, remoteHost: "127.0.0.1", remotePort: echoPort }],
      },
    });
    const changes: number[] = [];
    const tunnels = new TunnelService(connector, (l) => changes.push(l.length));
    const t = await tunnels.start(c, c.ssh!.tunnels![0]);
    const reply = await new Promise<string>((resolve, reject) => {
      const s = netConnect(t.localPort, "127.0.0.1", () => s.write("ping"));
      s.on("data", (d) => {
        resolve(d.toString());
        s.destroy();
      });
      s.on("error", reject);
    });
    expect(reply).toBe("ping");

    // SOCKS5 dinâmico até o mesmo eco.
    const d = await tunnels.start(c, { id: "d1", kind: "dynamic", localPort: 0 });
    const viaSocks = await new Promise<string>((resolve, reject) => {
      const s = netConnect(d.localPort, "127.0.0.1", () => s.write(Buffer.from([5, 1, 0])));
      let stage = 0;
      s.on("data", (buf) => {
        if (stage === 0) {
          stage = 1;
          const req = Buffer.from([5, 1, 0, 1, 127, 0, 0, 1, 0, 0]);
          req.writeUInt16BE(echoPort, 8);
          s.write(req);
        } else if (stage === 1) {
          stage = 2;
          expect(buf[1]).toBe(0);
          s.write("socks");
        } else {
          resolve(buf.toString());
          s.destroy();
        }
      });
      s.on("error", reject);
    });
    expect(viaSocks).toBe("socks");

    tunnels.stopAll();
    expect(tunnels.list()).toHaveLength(0);
    expect(changes.at(-1)).toBe(0);
    echo.close();
  });
});
