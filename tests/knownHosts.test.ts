import { createHmac } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  fingerprintOf,
  hostPattern,
  HostKeyStore,
  keyTypeOf,
  lineMatches,
  parseKnownHosts,
} from "../src/main/services/knownHosts";

function blob(type: string, body: string): Buffer {
  const t = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(t.length);
  return Buffer.concat([len, t, Buffer.from(body)]);
}

const ED = blob("ssh-ed25519", "chave-a");
const ED2 = blob("ssh-ed25519", "chave-b");
const RSA = blob("ssh-rsa", "chave-rsa");

describe("knownHosts helpers", () => {
  it("lê o tipo do blob e gera fingerprint no formato do OpenSSH", () => {
    expect(keyTypeOf(ED)).toBe("ssh-ed25519");
    expect(fingerprintOf(ED)).toMatch(/^SHA256:[A-Za-z0-9+/]+$/);
    expect(fingerprintOf(ED)).not.toContain("=");
  });

  it("usa [host]:porta fora da 22", () => {
    expect(hostPattern("a", 22)).toBe("a");
    expect(hostPattern("a", 2222)).toBe("[a]:2222");
  });

  it("casa linhas em claro, curingas, negação e hash", () => {
    const salt = Buffer.from("0123456789abcdef0123");
    const hash = createHmac("sha1", salt).update("[db.local]:2222").digest();
    const content = [
      "# comentário",
      `web1,web2 ssh-ed25519 ${ED.toString("base64")}`,
      `*.corp,!evil.corp ssh-rsa ${RSA.toString("base64")}`,
      `|1|${salt.toString("base64")}|${hash.toString("base64")} ssh-ed25519 ${ED2.toString("base64")}`,
      `@cert-authority *.x ssh-rsa ${RSA.toString("base64")}`,
    ].join("\n");
    const lines = parseKnownHosts(content);
    expect(lines).toHaveLength(3);
    expect(lineMatches(lines[0], "web2", 22)).toBe(true);
    expect(lineMatches(lines[0], "web3", 22)).toBe(false);
    expect(lineMatches(lines[1], "app.corp", 22)).toBe(true);
    expect(lineMatches(lines[1], "evil.corp", 22)).toBe(false);
    expect(lineMatches(lines[2], "db.local", 2222)).toBe(true);
    expect(lineMatches(lines[2], "db.local", 22)).toBe(false);
  });
});

describe("HostKeyStore", () => {
  const dir = mkdtempSync(join(tmpdir(), "outpost-kh-"));

  it("desconhecido -> salvo -> confere; troca do mesmo tipo é detectada", async () => {
    const store = new HostKeyStore(join(dir, "kh.json"), join(dir, "nao-existe"));
    await store.load();
    expect(store.check("srv", 22, ED).status).toBe("unknown");
    await store.add("srv", 22, ED);
    expect(store.check("srv", 22, ED).status).toBe("match");
    expect(store.check("SRV", 22, ED).status).toBe("match");
    const changed = store.check("srv", 22, ED2);
    expect(changed.status).toBe("changed");
    // Outro tipo de chave para o mesmo host não é troca: é chave nova.
    expect(store.check("srv", 22, RSA).status).toBe("unknown");
    // Persistiu.
    const again = new HostKeyStore(join(dir, "kh.json"), join(dir, "nao-existe"));
    await again.load();
    expect(again.list()).toHaveLength(1);
    await again.remove("srv", 22);
    expect(again.check("srv", 22, ED).status).toBe("unknown");
  });

  it("aproveita o ~/.ssh/known_hosts do usuário", async () => {
    const ext = join(dir, "known_hosts");
    writeFileSync(ext, `[box]:2200 ssh-ed25519 ${ED.toString("base64")}\n`);
    const store = new HostKeyStore(join(dir, "kh2.json"), ext);
    await store.load();
    expect(store.check("box", 2200, ED).status).toBe("match");
    expect(store.check("box", 2200, ED2).status).toBe("changed");
  });
});
