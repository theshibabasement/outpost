import { ipcMain } from "electron";
import { randomUUID } from "node:crypto";
import { IPC } from "@shared/ipc-contract";
import type {
  GroupInput,
  SaveConnectionPayload,
  VaultStatus,
} from "@shared/types";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { CredentialVault } from "../services/CredentialVault";

export interface DataServices {
  store: ConnectionStore;
  vault: CredentialVault;
}

/** Liga os canais de conexões, grupos e cofre aos serviços do main. */
export function registerDataIpc({ store, vault }: DataServices): void {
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
      const hasSecret =
        typeof payload.secret === "string" && payload.secret.length > 0;
      if (hasSecret && !connection.credentialRef) {
        connection.credentialRef = randomUUID();
      }
      const saved = await store.saveConnection(connection);
      if (hasSecret && saved.credentialRef) {
        await vault.store(saved.credentialRef, payload.secret as string);
      }
      return saved;
    },
  );

  ipcMain.handle(IPC.connections.delete, async (_e, id: string) => {
    const conn = store.getConnection(id);
    if (conn?.credentialRef && vault.has(conn.credentialRef)) {
      try {
        await vault.delete(conn.credentialRef);
      } catch {
        // segredo órfão é tolerável; não bloqueia a exclusão da conexão
      }
    }
    await store.deleteConnection(id);
  });

  // ---- Grupos ----
  ipcMain.handle(IPC.groups.list, () => store.listGroups());
  ipcMain.handle(IPC.groups.save, (_e, g: GroupInput) => store.saveGroup(g));
  ipcMain.handle(IPC.groups.delete, (_e, id: string) => store.deleteGroup(id));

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
}
