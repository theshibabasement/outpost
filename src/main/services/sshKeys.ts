import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { utils } from "ssh2";
import type { SshKeyInfo } from "@shared/types";

/** Arquivos que moram em ~/.ssh mas não são chave privada. */
const NOT_KEYS = new Set([
  "config",
  "environment",
  "known_hosts",
  "known_hosts.old",
  "authorized_keys",
  "authorized_keys2",
]);

export function sshDir(): string {
  return join(homedir(), ".ssh");
}

/** Ref do cofre onde a passphrase da chave fica, ao lado da própria chave. */
export function passphraseRef(credentialRef: string): string {
  return `${credentialRef}:passphrase`;
}

/**
 * Classifica o conteúdo de um arquivo: chave privada legível, chave privada
 * cifrada (exige passphrase) ou nada disso. `parseKey` do ssh2 é a mesma rotina
 * usada na conexão, então o que passa aqui conecta.
 */
export function inspectKeyContent(
  content: string,
  path: string,
): SshKeyInfo | null {
  if (!content.includes("PRIVATE KEY")) return null;
  const name = basename(path);
  const parsed = utils.parseKey(content);
  if (parsed instanceof Error) {
    // Sem passphrase, uma chave cifrada falha com mensagem específica; qualquer
    // outro erro é arquivo corrompido ou formato não suportado.
    if (/passphrase/i.test(parsed.message)) {
      return { name, path, encrypted: true, type: "" };
    }
    return null;
  }
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  return { name, path, encrypted: false, type: key.type };
}

export async function inspectKeyFile(path: string): Promise<SshKeyInfo | null> {
  try {
    return inspectKeyContent(await fs.readFile(path, "utf8"), path);
  } catch {
    return null;
  }
}

/** Chaves privadas em ~/.ssh, em ordem alfabética. Diretório ausente = lista vazia. */
export async function listSshKeys(dir: string = sshDir()): Promise<SshKeyInfo[]> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }

  const found: SshKeyInfo[] = [];
  for (const name of names) {
    if (NOT_KEYS.has(name) || name.endsWith(".pub")) continue;
    const info = await inspectKeyFile(join(dir, name));
    if (info) found.push(info);
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Valida chave + passphrase antes de guardar no cofre. Retorna a mensagem de erro
 * pronta para a UI, ou null se a chave abre. Falhar aqui evita salvar uma
 * credencial que só quebraria na hora de conectar.
 */
export function validateKey(
  content: string,
  passphrase?: string,
): string | null {
  const parsed = passphrase
    ? utils.parseKey(content, passphrase)
    : utils.parseKey(content);
  if (!(parsed instanceof Error)) return null;

  if (/passphrase/i.test(parsed.message)) {
    return passphrase
      ? "Passphrase incorreta para esta chave."
      : "Chave protegida por passphrase — informe a passphrase.";
  }
  return "Arquivo não é uma chave privada suportada.";
}
