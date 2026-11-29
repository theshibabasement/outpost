import { createHash, createHmac } from "node:crypto";
import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { KnownHost } from "@shared/types";

// Verificação de chave de host SSH. Sem ela o ssh2 aceita qualquer servidor e a
// senha pode ser entregue a quem estiver no meio do caminho (MITM).

/** Tipo da chave lido do próprio blob (primeira string do formato SSH). */
export function keyTypeOf(blob: Buffer): string {
  if (blob.length < 4) return "desconhecido";
  const len = blob.readUInt32BE(0);
  if (len <= 0 || len > 64 || 4 + len > blob.length) return "desconhecido";
  return blob.subarray(4, 4 + len).toString("ascii");
}

/** Impressão digital no formato do OpenSSH: `SHA256:<base64 sem padding>`. */
export function fingerprintOf(blob: Buffer): string {
  const b64 = createHash("sha256").update(blob).digest("base64");
  return `SHA256:${b64.replace(/=+$/, "")}`;
}

/** Como o OpenSSH grava o host: `host` na porta 22, `[host]:porta` nas demais. */
export function hostPattern(host: string, port: number): string {
  return port === 22 ? host : `[${host}]:${port}`;
}

export interface KnownHostLine {
  /** Padrões em claro; vazio quando a linha é hasheada. */
  patterns: string[];
  /** `|1|salt|hash` — hosts hasheados (HashKnownHosts yes). */
  hashed?: { salt: Buffer; hash: Buffer };
  keyType: string;
  key: Buffer;
}

/** Parseia um known_hosts do OpenSSH. Ignora @cert-authority, @revoked e lixo. */
export function parseKnownHosts(content: string): KnownHostLine[] {
  const out: KnownHostLine[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("@")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const [hosts, keyType, b64] = parts;
    const key = Buffer.from(b64, "base64");
    if (key.length === 0) continue;
    if (hosts.startsWith("|1|")) {
      const [, , salt, hash] = hosts.split("|");
      if (!salt || !hash) continue;
      out.push({
        patterns: [],
        hashed: {
          salt: Buffer.from(salt, "base64"),
          hash: Buffer.from(hash, "base64"),
        },
        keyType,
        key,
      });
    } else {
      out.push({ patterns: hosts.split(","), keyType, key });
    }
  }
  return out;
}

function globToRegExp(glob: string): RegExp {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${esc.replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
}

/** A linha vale para este host:porta? Respeita hash, curingas e negação (`!`). */
export function lineMatches(
  line: KnownHostLine,
  host: string,
  port: number,
): boolean {
  const target = hostPattern(host, port);
  if (line.hashed) {
    const h = createHmac("sha1", line.hashed.salt).update(target).digest();
    return h.equals(line.hashed.hash);
  }
  let matched = false;
  for (const p of line.patterns) {
    const negated = p.startsWith("!");
    const pat = negated ? p.slice(1) : p;
    if (globToRegExp(pat).test(target)) {
      if (negated) return false;
      matched = true;
    }
  }
  return matched;
}

export type HostKeyCheck =
  | { status: "match" }
  | { status: "unknown" }
  | { status: "changed"; knownFingerprint: string };

interface StoredHost {
  host: string;
  port: number;
  keyType: string;
  /** base64 do blob da chave pública. */
  key: string;
  addedAt: string;
}

interface StoreFile {
  version: number;
  hosts: StoredHost[];
}

/**
 * Hosts conhecidos do Outpost (JSON próprio) + leitura do `~/.ssh/known_hosts` do
 * usuário, para não perguntar de novo por servidores que ele já confirmou no
 * OpenSSH. O arquivo do OpenSSH nunca é escrito.
 */
export class HostKeyStore {
  private hosts: StoredHost[] = [];
  private external: KnownHostLine[] = [];

  constructor(
    private readonly filePath: string,
    private readonly externalPath: string = join(
      homedir(),
      ".ssh",
      "known_hosts",
    ),
  ) {}

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreFile>;
      this.hosts = parsed.hosts ?? [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      this.hosts = [];
    }
    await this.reloadExternal();
  }

  async reloadExternal(): Promise<void> {
    try {
      this.external = parseKnownHosts(
        await fs.readFile(this.externalPath, "utf8"),
      );
    } catch {
      this.external = [];
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    const data: StoreFile = { version: 1, hosts: this.hosts };
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
    await fs.rename(tmp, this.filePath);
  }

  /**
   * Mesma semântica do OpenSSH: confere se alguma chave salva é idêntica; se há
   * chave do MESMO tipo diferente, é troca (possível ataque); senão, desconhecido.
   */
  check(host: string, port: number, blob: Buffer): HostKeyCheck {
    const keyType = keyTypeOf(blob);
    const candidates: { keyType: string; key: Buffer }[] = [
      ...this.hosts
        .filter(
          (h) => h.host.toLowerCase() === host.toLowerCase() && h.port === port,
        )
        .map((h) => ({ keyType: h.keyType, key: Buffer.from(h.key, "base64") })),
      ...this.external.filter((l) => lineMatches(l, host, port)),
    ];
    if (candidates.some((c) => c.key.equals(blob))) return { status: "match" };
    const sameType = candidates.find((c) => c.keyType === keyType);
    if (sameType) {
      return {
        status: "changed",
        knownFingerprint: fingerprintOf(sameType.key),
      };
    }
    return { status: "unknown" };
  }

  /** Salva (ou substitui, para o mesmo tipo) a chave do host. */
  async add(host: string, port: number, blob: Buffer): Promise<void> {
    const keyType = keyTypeOf(blob);
    this.hosts = this.hosts.filter(
      (h) =>
        !(
          h.host.toLowerCase() === host.toLowerCase() &&
          h.port === port &&
          h.keyType === keyType
        ),
    );
    this.hosts.push({
      host,
      port,
      keyType,
      key: blob.toString("base64"),
      addedAt: new Date().toISOString(),
    });
    await this.persist();
  }

  list(): KnownHost[] {
    return this.hosts
      .map((h) => ({
        host: h.host,
        port: h.port,
        keyType: h.keyType,
        fingerprint: fingerprintOf(Buffer.from(h.key, "base64")),
        addedAt: h.addedAt,
      }))
      .sort((a, b) => a.host.localeCompare(b.host));
  }

  /** Esquece as chaves de um host (para aceitar uma troca legítima). */
  async remove(host: string, port: number): Promise<void> {
    this.hosts = this.hosts.filter(
      (h) => !(h.host.toLowerCase() === host.toLowerCase() && h.port === port),
    );
    await this.persist();
  }
}
