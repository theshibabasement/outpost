import type { Connection, Identity } from "@shared/types";
import type { ConnectionStore } from "./ConnectionStore";
import type { CredentialVault } from "./CredentialVault";
import { passphraseRef } from "./sshKeys";

/**
 * Aplica a identidade vinculada: usuário, domínio e credencial passam a vir dela.
 * Função pura — devolve uma cópia, nunca altera a conexão salva.
 */
export function applyIdentity(c: Connection, identity?: Identity): Connection {
  if (!identity) return c;
  const out: Connection = {
    ...c,
    username: identity.username,
    domain: identity.domain ?? c.domain,
    credentialRef: identity.credentialRef,
  };
  if (c.protocol === "ssh") {
    out.ssh = {
      ...(c.ssh ?? { authMethod: "password" }),
      authMethod: identity.kind === "key" ? "key" : "password",
    };
  }
  return out;
}

export interface ResolvedConnection {
  /** Conexão com a identidade já aplicada. */
  conn: Connection;
  /** Senha ou conteúdo da chave privada. */
  secret?: string;
  passphrase?: string;
}

/**
 * Resolve identidade + segredos do cofre. Cofre bloqueado ou segredo ausente não é
 * erro: o protocolo pede a credencial (mstsc) ou a autenticação falha com mensagem.
 */
export async function resolveConnection(
  input: Connection,
  store: ConnectionStore,
  vault: CredentialVault,
): Promise<ResolvedConnection> {
  const identity = input.identityId
    ? store.getIdentity(input.identityId)
    : undefined;
  const conn = applyIdentity(input, identity);
  const ref = conn.credentialRef;
  if (!ref || !vault.has(ref) || vault.isLocked()) return { conn };
  try {
    const secret = await vault.retrieve(ref);
    const pRef = passphraseRef(ref);
    const passphrase = vault.has(pRef) ? await vault.retrieve(pRef) : undefined;
    return { conn, secret, passphrase };
  } catch {
    return { conn };
  }
}
