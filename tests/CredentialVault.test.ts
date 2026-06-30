import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CredentialVault,
  type Encryptor,
} from "../src/main/services/CredentialVault";

/** Simula o DPAPI (opaco) com um XOR reversível — não-identidade, para o teste de
 *  "sem texto plano" ser significativo mesmo sem senha-mestra. */
class FakeEncryptor implements Encryptor {
  readonly available = true;
  private xor(b: Buffer): Buffer {
    const out = Buffer.alloc(b.length);
    for (let i = 0; i < b.length; i++) out[i] = b[i] ^ 0x5a;
    return out;
  }
  encrypt(plain: Buffer): Buffer {
    return this.xor(plain);
  }
  decrypt(enc: Buffer): Buffer {
    return this.xor(enc);
  }
}

describe("CredentialVault", () => {
  let dir: string;
  let path: string;
  const enc = new FakeEncryptor();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "outpost-vault-"));
    path = join(dir, "vault.json");
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("round-trip de segredo sem senha-mestra", async () => {
    const v = new CredentialVault(path, enc);
    await v.load();
    await v.store("cred-1", "segredo-super");
    expect(await v.retrieve("cred-1")).toBe("segredo-super");
    expect(v.has("cred-1")).toBe(true);
  });

  it("persiste cifrado e recarrega; sem texto plano no arquivo", async () => {
    const v = new CredentialVault(path, enc);
    await v.load();
    await v.store("cred-1", "minha-senha-123");
    const raw = await readFile(path, "utf8");
    expect(raw).not.toContain("minha-senha-123");

    const v2 = new CredentialVault(path, enc);
    await v2.load();
    expect(await v2.retrieve("cred-1")).toBe("minha-senha-123");
  });

  it("senha-mestra: bloqueia ao reabrir e exige unlock correto", async () => {
    const v = new CredentialVault(path, enc);
    await v.load();
    await v.setMaster("mestra-forte");
    await v.store("c", "top-secret");
    expect(v.hasMaster()).toBe(true);
    expect(v.isLocked()).toBe(false);

    // arquivo não pode conter o segredo em claro
    const raw = await readFile(path, "utf8");
    expect(raw).not.toContain("top-secret");

    const v2 = new CredentialVault(path, enc);
    await v2.load();
    expect(v2.isLocked()).toBe(true);
    await expect(v2.retrieve("c")).rejects.toThrow();
    await expect(v2.unlock("senha-errada")).rejects.toThrow();

    await v2.unlock("mestra-forte");
    expect(v2.isLocked()).toBe(false);
    expect(await v2.retrieve("c")).toBe("top-secret");
  });

  it("define senha-mestra re-protegendo segredos já existentes", async () => {
    const v = new CredentialVault(path, enc);
    await v.load();
    await v.store("antigo", "valor-antigo");
    await v.setMaster("nova-mestra");

    const v2 = new CredentialVault(path, enc);
    await v2.load();
    await v2.unlock("nova-mestra");
    expect(await v2.retrieve("antigo")).toBe("valor-antigo");
  });

  it("remove credencial", async () => {
    const v = new CredentialVault(path, enc);
    await v.load();
    await v.store("c", "x");
    await v.delete("c");
    expect(v.has("c")).toBe(false);
    await expect(v.retrieve("c")).rejects.toThrow();
  });
});
