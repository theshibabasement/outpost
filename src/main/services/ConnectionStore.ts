import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { dirname } from "node:path";
import type {
  Connection,
  ConnectionInput,
  Group,
  GroupInput,
  Identity,
  IdentityInput,
  Snippet,
  SnippetInput,
  TerminalProfile,
  TerminalProfileInput,
} from "@shared/types";

interface StoreData {
  version: number;
  connections: Connection[];
  groups: Group[];
  identities: Identity[];
  profiles: TerminalProfile[];
  snippets: Snippet[];
}

/** Formato atual do arquivo. Bump só quando a leitura antiga deixar de servir. */
export const STORE_SCHEMA_VERSION = 1;

function empty(): StoreData {
  return {
    version: STORE_SCHEMA_VERSION,
    connections: [],
    groups: [],
    identities: [],
    profiles: [],
    snippets: [],
  };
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
        // Coleções adicionadas depois da v1 — ausentes em arquivos antigos.
        identities: parsed.identities ?? [],
        profiles: parsed.profiles ?? [],
        snippets: parsed.snippets ?? [],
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

  // ---- Identidades ----

  listIdentities(): Identity[] {
    return byName(this.data.identities);
  }

  getIdentity(id: string): Identity | undefined {
    return this.data.identities.find((i) => i.id === id);
  }

  async saveIdentity(input: IdentityInput): Promise<Identity> {
    const now = new Date().toISOString();
    const idx = input.id
      ? this.data.identities.findIndex((i) => i.id === input.id)
      : -1;
    if (idx >= 0) {
      const prev = this.data.identities[idx];
      const updated: Identity = {
        ...prev,
        ...input,
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: now,
      };
      this.data.identities[idx] = updated;
      await this.persist();
      return updated;
    }
    const created: Identity = {
      ...input,
      id: input.id ?? randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.data.identities.push(created);
    await this.persist();
    return created;
  }

  /** Remove a identidade e desvincula as conexões que a usavam. */
  async deleteIdentity(id: string): Promise<void> {
    this.data.identities = this.data.identities.filter((i) => i.id !== id);
    for (const c of this.data.connections) {
      if (c.identityId === id) c.identityId = undefined;
    }
    await this.persist();
  }

  // ---- Perfis de terminal ----

  listProfiles(): TerminalProfile[] {
    return byName(this.data.profiles);
  }

  getProfile(id: string): TerminalProfile | undefined {
    return this.data.profiles.find((p) => p.id === id);
  }

  async saveProfile(input: TerminalProfileInput): Promise<TerminalProfile> {
    const saved = upsert(this.data.profiles, input);
    // Só um perfil padrão por vez.
    if (saved.isDefault) {
      for (const p of this.data.profiles) {
        if (p.id !== saved.id) p.isDefault = false;
      }
    }
    await this.persist();
    return saved;
  }

  async deleteProfile(id: string): Promise<void> {
    this.data.profiles = this.data.profiles.filter((p) => p.id !== id);
    await this.persist();
  }

  // ---- Snippets ----

  listSnippets(): Snippet[] {
    return byName(this.data.snippets);
  }

  async saveSnippet(input: SnippetInput): Promise<Snippet> {
    const saved = upsert(this.data.snippets, input);
    await this.persist();
    return saved;
  }

  async deleteSnippet(id: string): Promise<void> {
    this.data.snippets = this.data.snippets.filter((s) => s.id !== id);
    await this.persist();
  }

  // ---- Backup ----

  /** Cópia profunda de tudo (sem segredos — esses ficam no cofre). */
  snapshot(): Omit<StoreData, "version"> {
    const { version: _v, ...rest } = this.data;
    return JSON.parse(JSON.stringify(rest)) as Omit<StoreData, "version">;
  }

  /**
   * Mescla dados restaurados de um backup: itens com o mesmo id são substituídos,
   * os demais adicionados. Nada existente é apagado.
   */
  async merge(incoming: Partial<Omit<StoreData, "version">>): Promise<void> {
    const mergeById = <T extends { id: string }>(cur: T[], inc?: T[]): T[] => {
      if (!inc?.length) return cur;
      const map = new Map(cur.map((x) => [x.id, x]));
      for (const x of inc) map.set(x.id, x);
      return [...map.values()];
    };
    this.data.connections = mergeById(
      this.data.connections,
      incoming.connections,
    );
    this.data.groups = mergeById(this.data.groups, incoming.groups);
    this.data.identities = mergeById(
      this.data.identities,
      incoming.identities,
    );
    this.data.profiles = mergeById(this.data.profiles, incoming.profiles);
    this.data.snippets = mergeById(this.data.snippets, incoming.snippets);
    await this.persist();
  }
}

function byName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
  );
}

function upsert<T extends { id: string }>(
  items: T[],
  input: Omit<T, "id"> & { id?: string },
): T {
  const idx = input.id ? items.findIndex((x) => x.id === input.id) : -1;
  if (idx >= 0) {
    const updated = { ...items[idx], ...input, id: items[idx].id } as T;
    items[idx] = updated;
    return updated;
  }
  const created = { ...input, id: input.id ?? randomUUID() } as T;
  items.push(created);
  return created;
}
