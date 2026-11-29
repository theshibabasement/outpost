import { BrowserWindow, dialog, ipcMain } from "electron";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { basename } from "node:path";
import { IPC } from "@shared/ipc-contract";
import type {
  Connection,
  GroupInput,
  ImportResult,
  SaveConnectionPayload,
  SaveIdentityPayload,
  VaultStatus,
} from "@shared/types";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { CredentialVault } from "../services/CredentialVault";
import type { RdpLauncher } from "../services/RdpLauncher";
import type { TunnelService } from "../services/TunnelService";
import { resolveConnection } from "../services/credentials";
import { parseRdpFile } from "../services/rdpFile";
import { passphraseRef, validateKey } from "../services/sshKeys";

export interface DataServices {
  store: ConnectionStore;
  vault: CredentialVault;
  rdp: RdpLauncher;
  tunnels: TunnelService;
}

/** Lê e valida a chave privada no main: o conteúdo nunca passa pelo renderer. */
async function readKey(path: string, passphrase?: string): Promise<string> {
  const content = await fs.readFile(path, "utf8");
  const problem = validateKey(content, passphrase);
  if (problem) throw new Error(problem);
  return content;
}

/**
 * Guarda segredo (senha ou chave) e passphrase sob `ref`. A passphrase acompanha a
 * chave: some quando a chave é trocada por uma sem passphrase, senão sobraria a
 * antiga e a conexão falharia.
 */
async function storeSecrets(
  vault: CredentialVault,
  ref: string,
  secret: string | undefined,
  keyImported: boolean,
  passphrase: string | undefined,
): Promise<void> {
  if (secret) await vault.store(ref, secret);
  if (keyImported) {
    const pRef = passphraseRef(ref);
    if (passphrase) await vault.store(pRef, passphrase);
    else if (vault.has(pRef)) await vault.delete(pRef);
  }
}

async function deleteSecrets(vault: CredentialVault, ref?: string): Promise<void> {
  if (!ref) return;
  for (const r of [ref, passphraseRef(ref)]) {
    if (!vault.has(r)) continue;
    try {
      await vault.delete(r);
    } catch {
      // segredo órfão é tolerável; não bloqueia a exclusão
    }
  }
}

/** Liga os canais de conexões, grupos, identidades e cofre aos serviços do main. */
export function registerDataIpc({ store, vault, rdp, tunnels }: DataServices): void {
  // ---- Conexões ----
  ipcMain.handle(IPC.connections.list, () => store.listConnections());
  ipcMain.handle(
    IPC.connections.get,
    (_e, id: string) => store.getConnection(id) ?? null,
  );

  ipcMain.handle(
    IPC.connections.save,
    async (_e, payload: SaveConnectionPayload) => {
      const connection = { ...payload.connection };
      let secret = payload.secret;

      if (payload.keyPath) {
        secret = await readKey(payload.keyPath, payload.passphrase);
        connection.ssh = {
          ...(connection.ssh ?? { authMethod: "key" }),
          authMethod: "key",
          privateKeyPath: payload.keyPath,
        };
      }

      const hasSecret = typeof secret === "string" && secret.length > 0;
      if (hasSecret && !connection.credentialRef) {
        connection.credentialRef = randomUUID();
      }
      const saved = await store.saveConnection(connection);
      if (saved.credentialRef) {
        await storeSecrets(
          vault,
          saved.credentialRef,
          hasSecret ? secret : undefined,
          Boolean(payload.keyPath),
          payload.passphrase,
        );
      }
      return saved;
    },
  );

  ipcMain.handle(IPC.connections.delete, async (_e, id: string) => {
    await deleteSecrets(vault, store.getConnection(id)?.credentialRef);
    await store.deleteConnection(id);
  });

  // ---- Identidades ----
  ipcMain.handle(IPC.identities.list, () => store.listIdentities());
  ipcMain.handle(
    IPC.identities.save,
    async (_e, payload: SaveIdentityPayload) => {
      const identity = { ...payload.identity };
      let secret = payload.secret;
      if (payload.keyPath) {
        secret = await readKey(payload.keyPath, payload.passphrase);
        identity.kind = "key";
        identity.keyPath = payload.keyPath;
      }
      const hasSecret = typeof secret === "string" && secret.length > 0;
      if (hasSecret && !identity.credentialRef) {
        identity.credentialRef = randomUUID();
      }
      const saved = await store.saveIdentity(identity);
      if (saved.credentialRef) {
        await storeSecrets(
          vault,
          saved.credentialRef,
          hasSecret ? secret : undefined,
          Boolean(payload.keyPath),
          payload.passphrase,
        );
      }
      return saved;
    },
  );
  ipcMain.handle(IPC.identities.delete, async (_e, id: string) => {
    await deleteSecrets(vault, store.getIdentity(id)?.credentialRef);
    await store.deleteIdentity(id);
  });

  // ---- Grupos ----
  ipcMain.handle(IPC.groups.list, () => store.listGroups());
  ipcMain.handle(IPC.groups.save, (_e, g: GroupInput) => store.saveGroup(g));
  ipcMain.handle(IPC.groups.delete, (_e, id: string) => store.deleteGroup(id));
  ipcMain.handle(IPC.groups.reorder, (_e, orderedIds: string[]) =>
    store.reorderGroups(orderedIds),
  );

  // ---- Cofre ----
  ipcMain.handle(IPC.vault.status, (): VaultStatus => ({
    available: vault.encryptionAvailable(),
    hasMaster: vault.hasMaster(),
    locked: vault.isLocked(),
  }));
  ipcMain.handle(IPC.vault.setMaster, (_e, password: string) =>
    vault.setMaster(password),
  );
  ipcMain.handle(IPC.vault.unlock, (_e, password: string) =>
    vault.unlock(password),
  );
  ipcMain.handle(IPC.vault.lock, () => vault.lock());

  // ---- RDP ----
  const rdpTarget = (id: string): Connection => {
    const conn = store.getConnection(id);
    if (!conn) throw new Error("Conexão não encontrada");
    if (conn.protocol !== "rdp") throw new Error("Conexão não é RDP");
    return conn;
  };

  ipcMain.handle(IPC.rdp.connect, async (_e, id: string) => {
    const { conn, secret } = await resolveConnection(rdpTarget(id), store, vault);

    // RDP via SSH: túnel local efêmero pelo bastião; o mstsc fala com 127.0.0.1
    // e o túnel fecha junto com a janela do mstsc.
    const viaId = conn.rdp?.viaSshConnectionId;
    if (viaId) {
      const ssh = store.getConnection(viaId);
      if (!ssh || ssh.protocol !== "ssh") {
        throw new Error("A conexão SSH usada como túnel não existe mais.");
      }
      const t = await tunnels.startEphemeral(ssh, conn.host, conn.port);
      try {
        await rdp.connect(
          { ...conn, host: "127.0.0.1", port: t.localPort },
          secret,
          () => tunnels.stop(t.id),
        );
      } catch (err) {
        tunnels.stop(t.id);
        throw err;
      }
    } else {
      await rdp.connect(conn, secret);
    }
    await store.touchLastConnected(id);
  });

  ipcMain.handle(IPC.rdp.openExplorer, async (_e, id: string) => {
    const { conn, secret } = await resolveConnection(rdpTarget(id), store, vault);
    return rdp.openExplorer(conn, secret);
  });

  ipcMain.handle(IPC.rdp.mountShare, async (_e, id: string) => {
    const { conn, secret } = await resolveConnection(rdpTarget(id), store, vault);
    return rdp.authenticateShare(conn, secret);
  });

  ipcMain.handle(IPC.rdp.import, async (e): Promise<ImportResult> => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const result = await dialog.showOpenDialog(win!, {
      title: "Importar arquivos .rdp",
      filters: [{ name: "Conexão RDP", extensions: ["rdp"] }],
      properties: ["openFile", "multiSelections"],
    });
    if (result.canceled) return { imported: 0 };

    let imported = 0;
    for (const file of result.filePaths) {
      try {
        const content = await fs.readFile(file, "utf8");
        const parsed = parseRdpFile(content, basename(file, ".rdp"));
        if (!parsed) continue;
        await store.saveConnection({
          name: parsed.name || parsed.host,
          protocol: "rdp",
          host: parsed.host,
          port: parsed.port,
          username: parsed.username,
          domain: parsed.domain,
          tags: [],
          favorite: false,
          rdp: parsed.rdp,
        });
        imported++;
      } catch {
        // arquivo inválido — pula
      }
    }
    return { imported };
  });
}
