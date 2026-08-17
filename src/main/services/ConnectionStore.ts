import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { dirname } from "node:path";
import type {
  Connection,
  ConnectionInput,
  Group,
  GroupInput,
} from "@shared/types";

interface StoreData {
  version: number;
  connections: Connection[];
  groups: Group[];
}

/** Formato atual do arquivo. Bump só quando a leitura antiga deixar de servir. */
export const STORE_SCHEMA_VERSION = 1;

function empty(): StoreData {
  return { version: STORE_SCHEMA_VERSION, connections: [], groups: [] };
}

/**
 * Persistência das conexões e grupos em um único JSON, com escrita atômica
 * (tmp + rename). NUNCA armazena segredos — senhas/chaves ficam no CredentialVault,
 * referenciadas por `credentialRef`.
 */
export class ConnectionStore {
  private data: StoreData = empty();

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      const version = parsed.version ?? STORE_SCHEMA_VERSION;
      if (version > STORE_SCHEMA_VERSION) {
        // Arquivo escrito por uma versão mais nova do Outpost (downgrade do
        // instalador): guarda uma cópia antes, senão o primeiro save
        // sobrescreveria dados que esta build não sabe ler.
        await fs.rename(this.filePath, `${this.filePath}.v${version}.bak`);
        this.data = empty();
        return;
      }
      this.data = {
        version: STORE_SCHEMA_VERSION,
        connections: parsed.connections ?? [],
        groups: parsed.groups ?? [],
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      this.data = empty();
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.data, null, 2), "utf8");
    await fs.rename(tmp, this.filePath);
  }

  // ---- Conexões ----

  listConnections(): Connection[] {
    return [...this.data.connections].sort((a, b) =>
      a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
    );
  }

  getConnection(id: string): Connection | undefined {
    return this.data.connections.find((c) => c.id === id);
  }

  async saveConnection(input: ConnectionInput): Promise<Connection> {
    const now = new Date().toISOString();
    const idx = input.id
      ? this.data.connections.findIndex((c) => c.id === input.id)
      : -1;

    if (idx >= 0) {
      const prev = this.data.connections[idx];
      const updated: Connection = {
        ...prev,
        ...input,
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: now,
      };
      this.data.connections[idx] = updated;
      await this.persist();
      return updated;
    }

    const created: Connection = {
      ...input,
      id: input.id ?? randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.data.connections.push(created);
    await this.persist();
    return created;
  }

  async deleteConnection(id: string): Promise<void> {
    this.data.connections = this.data.connections.filter((c) => c.id !== id);
    await this.persist();
  }

  async touchLastConnected(id: string): Promise<void> {
    const c = this.getConnection(id);
    if (!c) return;
    c.lastConnectedAt = new Date().toISOString();
    await this.persist();
  }

  // ---- Grupos ----

  listGroups(): Group[] {
    return [...this.data.groups].sort((a, b) => a.order - b.order);
  }

  async saveGroup(input: GroupInput): Promise<Group> {
    const idx = input.id
      ? this.data.groups.findIndex((g) => g.id === input.id)
      : -1;
    if (idx >= 0) {
      const updated: Group = {
        ...this.data.groups[idx],
        ...input,
        id: this.data.groups[idx].id,
      };
      this.data.groups[idx] = updated;
      await this.persist();
      return updated;
    }
    const created: Group = { ...input, id: input.id ?? randomUUID() };
    this.data.groups.push(created);
    await this.persist();
    return created;
  }

  async deleteGroup(id: string): Promise<void> {
    this.data.groups = this.data.groups.filter((g) => g.id !== id);
    for (const c of this.data.connections) {
      if (c.groupId === id) c.groupId = undefined;
    }
    await this.persist();
  }

  /** Reordena os grupos: `order` de cada grupo passa a ser sua posição em `orderedIds`. */
  async reorderGroups(orderedIds: string[]): Promise<void> {
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    for (const g of this.data.groups) {
      const p = pos.get(g.id);
      if (p !== undefined) g.order = p;
    }
    await this.persist();
  }
}
