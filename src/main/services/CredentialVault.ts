import { promises as fs } from "node:fs";
import { dirname } from "node:path";
import { aesDecrypt, aesEncrypt, deriveKey, newSalt } from "../util/crypto";

/**
 * Camada de cifra opaca atrelada ao SO. Em produção é o `safeStorage` do Electron
 * (DPAPI no Windows). Abstrair permite testar o cofre sem o runtime do Electron.
 */
export interface Encryptor {
  readonly available: boolean;
  encrypt(plain: Buffer): Buffer;
  decrypt(enc: Buffer): Buffer;
}

interface VaultFile {
  version: number;
  /** base64 do salt do scrypt — presente quando há senha-mestra. */
  salt?: string;
  /** base64 do verificador (AES-GCM de VERIFY_CONST) — valida a senha no unlock. */
  verifier?: string;
  /** ref -> base64( DPAPI( inner ) ), onde inner é o segredo ou seu wrap AES-GCM. */
  entries: Record<string, string>;
}

const VERIFY_CONST = Buffer.from("outpost-verify-v1");

/** Formato atual do cofre. Bump só quando a leitura antiga deixar de servir. */
export const VAULT_SCHEMA_VERSION = 1;

/**
 * Cofre de credenciais. Cada segredo é cifrado por DPAPI (Encryptor). Com senha-mestra
 * ativa, há uma camada adicional AES-256-GCM (chave derivada por scrypt) sobre o segredo
 * antes do DPAPI — o cofre fica "bloqueado" até `unlock` fornecer a senha correta.
 */
export class CredentialVault {
  private file: VaultFile = { version: VAULT_SCHEMA_VERSION, entries: {} };
  private masterKey: Buffer | null = null;

  constructor(
    private readonly filePath: string,
    private readonly enc: Encryptor,
  ) {}

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<VaultFile>;
      const version = parsed.version ?? VAULT_SCHEMA_VERSION;
      if (version > VAULT_SCHEMA_VERSION) {
        // Cofre de uma versão mais nova: preserva o arquivo antes de recomeçar
        // vazio. Sem isso, o primeiro save destruiria segredos irrecuperáveis.
        await fs.rename(this.filePath, `${this.filePath}.v${version}.bak`);
        this.file = { version: VAULT_SCHEMA_VERSION, entries: {} };
        this.masterKey = null;
        return;
      }
      this.file = {
        version: VAULT_SCHEMA_VERSION,
        salt: parsed.salt,
        verifier: parsed.verifier,
        entries: parsed.entries ?? {},
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      this.file = { version: VAULT_SCHEMA_VERSION, entries: {} };
    }
    this.masterKey = null;
  }

  private async persist(): Promise<void> {
    await fs.mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.file, null, 2), "utf8");
    await fs.rename(tmp, this.filePath);
  }

  encryptionAvailable(): boolean {
    return this.enc.available;
  }

  hasMaster(): boolean {
    return Boolean(this.file.salt);
  }

  isLocked(): boolean {
    return this.hasMaster() && this.masterKey === null;
  }

  async unlock(password: string): Promise<void> {
    if (!this.file.salt || !this.file.verifier) {
      throw new Error("Cofre sem senha-mestra definida");
    }
    const key = deriveKey(password, Buffer.from(this.file.salt, "base64"));
    try {
      const out = aesDecrypt(key, Buffer.from(this.file.verifier, "base64"));
      if (!out.equals(VERIFY_CONST)) throw new Error("mismatch");
    } catch {
      throw new Error("Senha-mestra incorreta");
    }
    this.masterKey = key;
  }

  lock(): void {
    this.masterKey = null;
  }

  async setMaster(password: string): Promise<void> {
    if (this.hasMaster() && this.isLocked()) {
      throw new Error("Destrave o cofre antes de trocar a senha-mestra");
    }
    // Coleta os segredos atuais em claro ANTES de trocar a chave.
    const secrets = new Map<string, string>();
    for (const ref of Object.keys(this.file.entries)) {
      secrets.set(ref, await this.retrieve(ref));
    }

    const salt = newSalt();
    const key = deriveKey(password, salt);
    this.file.salt = salt.toString("base64");
    this.file.verifier = aesEncrypt(key, VERIFY_CONST).toString("base64");
    this.masterKey = key;

    for (const [ref, secret] of secrets) {
      this.file.entries[ref] = this.wrapAndEncrypt(secret).toString("base64");
    }
    await this.persist();
  }

  private wrapAndEncrypt(secret: string): Buffer {
    let inner: Buffer = Buffer.from(secret, "utf8");
    if (this.masterKey) inner = aesEncrypt(this.masterKey, inner);
    return this.enc.encrypt(inner);
  }

  private decryptAndUnwrap(stored: Buffer): string {
    let inner: Buffer = this.enc.decrypt(stored);
    if (this.hasMaster()) {
      if (!this.masterKey) throw new Error("Cofre bloqueado");
      inner = aesDecrypt(this.masterKey, inner);
    }
    return inner.toString("utf8");
  }

  async store(ref: string, secret: string): Promise<void> {
    if (this.isLocked()) throw new Error("Cofre bloqueado");
    this.file.entries[ref] = this.wrapAndEncrypt(secret).toString("base64");
    await this.persist();
  }

  async retrieve(ref: string): Promise<string> {
    const stored = this.file.entries[ref];
    if (stored === undefined)
      throw new Error(`Credencial não encontrada: ${ref}`);
    return this.decryptAndUnwrap(Buffer.from(stored, "base64"));
  }

  has(ref: string): boolean {
    return this.file.entries[ref] !== undefined;
  }

  async delete(ref: string): Promise<void> {
    delete this.file.entries[ref];
    await this.persist();
  }
}
