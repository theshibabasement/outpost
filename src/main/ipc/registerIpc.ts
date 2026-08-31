import { BrowserWindow, dialog, ipcMain } from "electron";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { basename } from "node:path";
import { IPC } from "@shared/ipc-contract";
import type {
  GroupInput,
  ImportResult,
  SaveConnectionPayload,
  VaultStatus,
} from "@shared/types";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { CredentialVault } from "../services/CredentialVault";
import type { RdpLauncher } from "../services/RdpLauncher";
import { parseRdpFile } from "../services/rdpFile";
import { passphraseRef, validateKey } from "../services/sshKeys";

export interface DataServices {
  store: ConnectionStore;
  vault: CredentialVault;
  rdp: RdpLauncher;
}

/** Liga os canais de conexões, grupos e cofre aos serviços do main. */
export function registerDataIpc({ store, vault, rdp }: DataServices): void {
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

      // Importação de chave privada: o renderer manda o caminho, o conteúdo é
      // lido aqui e segue direto para o cofre. Validar antes de salvar evita
      // gravar uma credencial que só quebraria na hora de conectar.
      if (payload.keyPath) {
        const content = await fs.readFile(payload.keyPath, "utf8");
        const problem = validateKey(content, payload.passphrase);
        if (problem) throw new Error(problem);
        secret = content;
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
      if (hasSecret && saved.credentialRef) {
        await vault.store(saved.credentialRef, secret as string);
      }

      // Passphrase acompanha a chave: some quando a chave é trocada por uma sem
      // passphrase, senão sobraria a antiga e a conexão falharia.
      if (payload.keyPath && saved.credentialRef) {
        const pRef = passphraseRef(saved.credentialRef);
        if (payload.passphrase) await vault.store(pRef, payload.passphrase);
        else if (vault.has(pRef)) await vault.delete(pRef);
      }
      return saved;
    },
  );

  ipcMain.handle(IPC.connections.delete, async (_e, id: string) => {
    const conn = store.getConnection(id);
    if (conn?.credentialRef) {
      for (const ref of [
        conn.credentialRef,
        passphraseRef(conn.credentialRef),
      ]) {
        if (!vault.has(ref)) continue;
        try {
          await vault.delete(ref);
        } catch {
          // segredo órfão é tolerável; não bloqueia a exclusão da conexão
        }
      }
    }
    await store.deleteConnection(id);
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
  ipcMain.handle(IPC.rdp.connect, async (_e, id: string) => {
    const conn = store.getConnection(id);
    if (!conn) throw new Error("Conexão não encontrada");
    if (conn.protocol !== "rdp") throw new Error("Conexão não é RDP");

    let secret: string | undefined;
    if (
      conn.credentialRef &&
      vault.has(conn.credentialRef) &&
      !vault.isLocked()
    ) {
      try {
        secret = await vault.retrieve(conn.credentialRef);
      } catch {
        // sem segredo acessível — mstsc pedirá a credencial
      }
    }

    await rdp.connect(conn, secret);
    await store.touchLastConnected(id);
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
