import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectionStore } from "../src/main/services/ConnectionStore";
import {
  CredentialVault,
  type Encryptor,
} from "../src/main/services/CredentialVault";

class NoopEncryptor implements Encryptor {
  readonly available = true;
  encrypt(plain: Buffer): Buffer {
    return plain;
  }
  decrypt(enc: Buffer): Buffer {
    return enc;
  }
}

/**
 * Rodar uma build antiga sobre dados de uma build nova (downgrade do instalador)
 * não pode sobrescrever em silêncio: o arquivo vira .bak antes de recomeçar.
 */
describe("compatibilidade de schema entre versões", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "outpost-schema-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("ConnectionStore preserva arquivo de versão futura em .bak", async () => {
    const path = join(dir, "connections.json");
    await writeFile(
      path,
      JSON.stringify({ version: 99, connections: [{ id: "x" }], groups: [] }),
      "utf8",
    );

    const store = new ConnectionStore(path);
    await store.load();

    expect(store.listConnections()).toHaveLength(0);
    const bak = JSON.parse(await readFile(`${path}.v99.bak`, "utf8")) as {
      version: number;
    };
    expect(bak.version).toBe(99);
  });

  it("CredentialVault preserva cofre de versão futura em .bak", async () => {
    const path = join(dir, "vault.json");
    await writeFile(
      path,
      JSON.stringify({ version: 99, entries: { ref: "opaco" }, salt: "abc" }),
      "utf8",
    );

    const vault = new CredentialVault(path, new NoopEncryptor());
    await vault.load();

    expect(vault.hasMaster()).toBe(false);
    const bak = JSON.parse(await readFile(`${path}.v99.bak`, "utf8")) as {
      entries: Record<string, string>;
    };
    expect(bak.entries.ref).toBe("opaco");
  });

  it("arquivo da versão atual carrega normalmente", async () => {
    const path = join(dir, "connections.json");
    await writeFile(
      path,
      JSON.stringify({ version: 1, connections: [], groups: [] }),
      "utf8",
    );

    const store = new ConnectionStore(path);
    await store.load();
    const g = await store.saveGroup({ name: "A", order: 0 });

    expect(store.listGroups().map((x) => x.id)).toEqual([g.id]);
  });
});
