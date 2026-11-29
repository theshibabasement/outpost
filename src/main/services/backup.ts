import { gunzipSync, gzipSync } from "node:zlib";
import { aesDecrypt, aesEncrypt, deriveKey, newSalt } from "../util/crypto";

// Backup portátil: o DPAPI prende o cofre ao usuário do Windows, então para levar
// conexões e senhas para outra máquina o pacote é recifrado com uma senha de
// exportação (scrypt + AES-256-GCM, a mesma camada da senha-mestra).

export const BACKUP_FORMAT = "outpost-backup";
export const BACKUP_VERSION = 1;

export interface BackupPayload<T = unknown> {
  exportedAt: string;
  appVersion: string;
  data: T;
  /** ref do cofre -> segredo em claro (só existe dentro do blob cifrado). */
  secrets: Record<string, string>;
}

interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  salt: string;
  blob: string;
}

export function encryptBackup(payload: BackupPayload, password: string): string {
  if (password.length < 8) {
    throw new Error("A senha do backup precisa de ao menos 8 caracteres.");
  }
  const salt = newSalt();
  const key = deriveKey(password, salt);
  const plain = gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    salt: salt.toString("base64"),
    blob: aesEncrypt(key, plain).toString("base64"),
  };
  return JSON.stringify(file);
}

export function decryptBackup<T = unknown>(
  text: string,
  password: string,
): BackupPayload<T> {
  let file: Partial<BackupFile>;
  try {
    file = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error("Arquivo não é um backup do Outpost.");
  }
  if (file.format !== BACKUP_FORMAT || !file.salt || !file.blob) {
    throw new Error("Arquivo não é um backup do Outpost.");
  }
  if ((file.version ?? 0) > BACKUP_VERSION) {
    throw new Error("Backup criado por uma versão mais nova do Outpost.");
  }
  const key = deriveKey(password, Buffer.from(file.salt, "base64"));
  let plain: Buffer;
  try {
    plain = aesDecrypt(key, Buffer.from(file.blob, "base64"));
  } catch {
    throw new Error("Senha do backup incorreta.");
  }
  return JSON.parse(gunzipSync(plain).toString("utf8")) as BackupPayload<T>;
}
