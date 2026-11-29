import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectionStore } from "../src/main/services/ConnectionStore";
import { DEFAULT_RDP_OPTIONS, type Connection } from "../src/shared/types";

type NewConnection = Omit<Connection, "id" | "createdAt" | "updatedAt">;

function baseConn(): NewConnection {
  return {
    name: "SRV-01",
    protocol: "rdp",
    host: "10.0.0.5",
    port: 3389,
    tags: ["prod"],
    favorite: false,
    rdp: DEFAULT_RDP_OPTIONS,
  };
}

describe("ConnectionStore", () => {
  let dir: string;
  let store: ConnectionStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "outpost-"));
    store = new ConnectionStore(join(dir, "store.json"));
    await store.load();
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("cria conexão com id e timestamps", async () => {
    const c = await store.saveConnection(baseConn());
    expect(c.id).toBeTruthy();
    expect(c.createdAt).toBeTruthy();
    expect(c.updatedAt).toBe(c.createdAt);
    expect(store.listConnections()).toHaveLength(1);
  });

  it("persiste no disco e recarrega; sem senha em texto", async () => {
    await store.saveConnection(baseConn());
    const reopened = new ConnectionStore(join(dir, "store.json"));
    await reopened.load();
    expect(reopened.listConnections()).toHaveLength(1);
    const raw = await readFile(join(dir, "store.json"), "utf8");
    expect(raw).not.toContain("password");
  });

  it("atualiza preservando id e createdAt", async () => {
    const c = await store.saveConnection(baseConn());
    const updated = await store.saveConnection({
      ...baseConn(),
      id: c.id,
      name: "SRV-01-renomeado",
    });
    expect(updated.id).toBe(c.id);
    expect(updated.createdAt).toBe(c.createdAt);
    expect(updated.name).toBe("SRV-01-renomeado");
    expect(store.listConnections()).toHaveLength(1);
  });

  it("exclui conexão", async () => {
    const c = await store.saveConnection(baseConn());
    await store.deleteConnection(c.id);
    expect(store.listConnections()).toHaveLength(0);
  });

  it("lista ordenada por nome", async () => {
    await store.saveConnection({ ...baseConn(), name: "Zulu" });
    await store.saveConnection({ ...baseConn(), name: "Alfa" });
    expect(store.listConnections().map((c) => c.name)).toEqual([
      "Alfa",
      "Zulu",
    ]);
  });

  it("reordena grupos por lista de ids", async () => {
    const a = await store.saveGroup({ name: "A", order: 0 });
    const b = await store.saveGroup({ name: "B", order: 1 });
    const c = await store.saveGroup({ name: "C", order: 2 });
    await store.reorderGroups([c.id, a.id, b.id]);
    expect(store.listGroups().map((g) => g.name)).toEqual(["C", "A", "B"]);
  });

  it("ao excluir grupo, desvincula conexões", async () => {
    const g = await store.saveGroup({ name: "Produção", order: 0 });
    const c = await store.saveConnection({ ...baseConn(), groupId: g.id });
    expect(store.getConnection(c.id)?.groupId).toBe(g.id);
    await store.deleteGroup(g.id);
    expect(store.getConnection(c.id)?.groupId).toBeUndefined();
    expect(store.listGroups()).toHaveLength(0);
  });
});

describe("ConnectionStore — identidades, perfis e snippets", () => {
  it("CRUD, padrão único e merge de backup", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { ConnectionStore } = await import("../src/main/services/ConnectionStore");
    const dir = await mkdtemp(join(tmpdir(), "outpost-store2-"));
    const store = new ConnectionStore(join(dir, "c.json"));
    await store.load();

    const ident = await store.saveIdentity({ name: "adm", username: "root", kind: "password" });
    const conn = await store.saveConnection({
      name: "a", protocol: "ssh", host: "h", port: 22, tags: [], favorite: false, identityId: ident.id,
    });
    await store.deleteIdentity(ident.id);
    expect(store.getConnection(conn.id)?.identityId).toBeUndefined();

    const p1 = await store.saveProfile({ name: "pwsh", kind: "local", isDefault: true });
    const p2 = await store.saveProfile({ name: "wsl", kind: "local", isDefault: true });
    expect(store.getProfile(p1.id)?.isDefault).toBe(false);
    expect(store.getProfile(p2.id)?.isDefault).toBe(true);

    await store.saveSnippet({ name: "uptime", command: "uptime" });
    const snap = store.snapshot();
    const other = new ConnectionStore(join(dir, "d.json"));
    await other.load();
    await other.merge(snap);
    expect(other.listProfiles()).toHaveLength(2);
    expect(other.listSnippets()[0].command).toBe("uptime");
    expect(other.listConnections()).toHaveLength(1);
  });
});
