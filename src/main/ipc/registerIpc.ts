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
