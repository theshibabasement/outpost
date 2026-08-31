import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { utils } from "ssh2";
import {
  inspectKeyContent,
  listSshKeys,
  passphraseRef,
  validateKey,
} from "../src/main/services/sshKeys";

const PASSPHRASE = "segredo-da-chave";

const plain = utils.generateKeyPairSync("ed25519");
const encrypted = utils.generateKeyPairSync("ed25519", {
  passphrase: PASSPHRASE,
  cipher: "aes256-cbc",
});

describe("inspectKeyContent", () => {
  it("reconhece chave privada legível e reporta o tipo", () => {
    const info = inspectKeyContent(plain.private, "/home/u/.ssh/id_ed25519");
    expect(info).toMatchObject({
      name: "id_ed25519",
      encrypted: false,
      type: "ssh-ed25519",
    });
  });

  it("marca chave protegida por passphrase", () => {
    const info = inspectKeyContent(encrypted.private, "/home/u/.ssh/id_rsa");
    expect(info?.encrypted).toBe(true);
  });

  it("ignora chave pública e arquivos que não são chave", () => {
    expect(inspectKeyContent(plain.public, "/x/id_ed25519.pub")).toBeNull();
    expect(inspectKeyContent("host ssh-rsa AAAA", "/x/known_hosts")).toBeNull();
  });
});

describe("listSshKeys", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "outpost-ssh-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("lista só as chaves privadas do diretório", async () => {
    await writeFile(join(dir, "id_ed25519"), plain.private, "utf8");
    await writeFile(join(dir, "id_ed25519.pub"), plain.public, "utf8");
    await writeFile(join(dir, "id_rsa"), encrypted.private, "utf8");
    await writeFile(join(dir, "known_hosts"), "srv ssh-rsa AAAA", "utf8");
    await writeFile(join(dir, "config"), "Host *", "utf8");

    const keys = await listSshKeys(dir);

    expect(keys.map((k) => k.name)).toEqual(["id_ed25519", "id_rsa"]);
    expect(keys[1]?.encrypted).toBe(true);
  });

  it("diretório inexistente devolve lista vazia", async () => {
    expect(await listSshKeys(join(dir, "sem-ssh"))).toEqual([]);
  });
});

describe("validateKey", () => {
  it("aceita chave sem passphrase", () => {
    expect(validateKey(plain.private)).toBeNull();
  });

  it("aceita chave cifrada com a passphrase correta", () => {
    expect(validateKey(encrypted.private, PASSPHRASE)).toBeNull();
  });

  it("cobra a passphrase quando ela falta", () => {
    expect(validateKey(encrypted.private)).toMatch(/informe a passphrase/i);
  });

  it("avisa quando a passphrase está errada", () => {
    expect(validateKey(encrypted.private, "errada")).toMatch(/incorreta/i);
  });

  it("rejeita arquivo que não é chave", () => {
    expect(validateKey("nada disso")).toMatch(/não é uma chave/i);
  });
});

describe("passphraseRef", () => {
  it("deriva um ref distinto do da chave", () => {
    expect(passphraseRef("abc")).toBe("abc:passphrase");
  });
});
