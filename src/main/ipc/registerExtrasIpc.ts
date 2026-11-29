import { BrowserWindow, app, dialog, ipcMain, shell } from "electron";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { IPC } from "@shared/ipc-contract";
import type {
  ActiveTunnel,
  BackupResult,
  Connection,
  HostKeyDecision,
  HostKeyPrompt,
  ImportResult,
  ImportSource,
  ProbeResult,
  SnippetInput,
  TerminalProfileInput,
} from "@shared/types";
import type { ConnectionStore } from "../services/ConnectionStore";
import type { CredentialVault } from "../services/CredentialVault";
import type { HostKeyStore } from "../services/knownHosts";
import type { SessionLogger } from "../services/SessionLogger";
import type { TunnelService } from "../services/TunnelService";
import { detectShells } from "../services/shells";
import { tailscaleStatus } from "../services/tailscale";
import { mapLimit, probe, wakeOnLan } from "../services/net";
import {
  parseMRemoteNg,
  parsePuttyReg,
  parseSshConfig,
  parseWinScpReg,
  toConnectionInput,
  type ImportedConnection,
} from "../services/importers";
import { decryptBackup, encryptBackup } from "../services/backup";
import { passphraseRef } from "../services/sshKeys";

const PROMPT_TIMEOUT_MS = 2 * 60_000;

/**
 * Ponte main -> renderer para confirmar chaves de host. O ssh2 fica esperando o
 * `verify` enquanto o usuário decide; sem janela ou sem resposta em 2 min, recusa.
 */
export class HostKeyPrompter {
  private pending = new Map<string, (d: HostKeyDecision) => void>();

  ask = (p: Omit<HostKeyPrompt, "requestId">): Promise<HostKeyDecision> => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win || win.webContents.isDestroyed()) return Promise.resolve("reject");
    const requestId = randomUUID();
    const prompt: HostKeyPrompt = { ...p, requestId };
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send(IPC.hostKeys.prompt, prompt);
    return new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      setTimeout(() => this.respond(requestId, "reject"), PROMPT_TIMEOUT_MS);
    });
  };

  respond(requestId: string, decision: HostKeyDecision): void {
    const resolve = this.pending.get(requestId);
    if (!resolve) return;
    this.pending.delete(requestId);
    resolve(decision);
  }
}

function regQuery(key: string): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      "reg.exe",
      ["query", key, "/s"],
      { windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout) => resolve(err ? "" : stdout),
    );
  });
}

async function pickFile(
  title: string,
  filters: Electron.FileFilter[],
  defaultPath?: string,
): Promise<string | null> {
  const win = BrowserWindow.getAllWindows()[0];
  const r = await dialog.showOpenDialog(win!, {
    title,
    defaultPath,
    filters,
    properties: ["openFile", "showHiddenFiles"],
  });
  return r.canceled ? null : (r.filePaths[0] ?? null);
}

async function readSource(source: ImportSource): Promise<ImportedConnection[] | null> {
  switch (source) {
    case "ssh-config": {
      const def = join(homedir(), ".ssh", "config");
      let path: string | null = def;
      try {
        await fs.access(def);
      } catch {
        path = await pickFile("Selecionar ssh config", [
          { name: "Todos os arquivos", extensions: ["*"] },
        ]);
      }
      if (!path) return null;
      return parseSshConfig(await fs.readFile(path, "utf8"));
    }
    case "putty":
      return parsePuttyReg(
        await regQuery("HKCU\\Software\\SimonTatham\\PuTTY\\Sessions"),
      );
    case "winscp":
      return parseWinScpReg(
        await regQuery("HKCU\\Software\\Martin Prikryl\\WinSCP 2\\Sessions"),
      );
    case "mremoteng": {
      const def = join(app.getPath("appData"), "mRemoteNG", "confCons.xml");
      const path = await pickFile(
        "Selecionar confCons.xml do mRemoteNG",
        [{ name: "mRemoteNG", extensions: ["xml"] }],
        def,
      );
      if (!path) return null;
      return parseMRemoteNg(await fs.readFile(path, "utf8"));
    }
  }
}

/** Grava os itens importados, pulando os que já existem (mesmo protocolo+host+porta+usuário). */
async function saveImported(
  store: ConnectionStore,
  items: ImportedConnection[],
): Promise<ImportResult> {
  const key = (c: { protocol: string; host: string; port: number; username?: string }): string =>
    `${c.protocol}|${c.host.toLowerCase()}|${c.port}|${c.username ?? ""}`;
  const existing = new Set(store.listConnections().map(key));
  const groupIds = new Map(store.listGroups().map((g) => [g.name, g.id]));
  const byName = new Map<string, Connection>();
  let imported = 0;
  let skipped = 0;

  for (const item of items) {
    const input = toConnectionInput(item);
    if (!input.host || existing.has(key({ ...input, port: input.port }))) {
      skipped++;
      continue;
    }
    if (item.group) {
      let gid = groupIds.get(item.group);
      if (!gid) {
        const g = await store.saveGroup({
          name: item.group,
          order: store.listGroups().length,
        });
        gid = g.id;
        groupIds.set(item.group, gid);
      }
      input.groupId = gid;
    }
    const saved = await store.saveConnection(input);
    existing.add(key(saved));
    byName.set(item.name, saved);
    imported++;
  }

  // Segunda passada: ProxyJump que aponta para outro host importado vira bastião.
  for (const item of items) {
    if (!item.jumpName) continue;
    const target = byName.get(item.name);
    const jump =
      byName.get(item.jumpName) ??
      store.listConnections().find((c) => c.name === item.jumpName && c.protocol === "ssh");
    if (target && jump && target.ssh) {
      await store.saveConnection({
        ...target,
        ssh: { ...target.ssh, jumpConnectionId: jump.id },
      });
    }
  }
  return { imported, skipped };
}

/** Refs do cofre usadas por conexões e identidades (inclui passphrases). */
function secretRefs(store: ConnectionStore): string[] {
  const refs = [
    ...store.listConnections().map((c) => c.credentialRef),
    ...store.listIdentities().map((i) => i.credentialRef),
  ].filter((r): r is string => Boolean(r));
  return refs.flatMap((r) => [r, passphraseRef(r)]);
}

export interface ExtrasServices {
  store: ConnectionStore;
  vault: CredentialVault;
  hostKeys: HostKeyStore;
  prompter: HostKeyPrompter;
  tunnels: TunnelService;
  logger: SessionLogger;
}

export function registerExtrasIpc({
  store,
  vault,
  hostKeys,
  prompter,
  tunnels,
  logger,
}: ExtrasServices): void {
  // ---- Perfis de terminal ----
  ipcMain.handle(IPC.profiles.list, () => store.listProfiles());
  ipcMain.handle(IPC.profiles.save, (_e, p: TerminalProfileInput) =>
    store.saveProfile(p),
  );
  ipcMain.handle(IPC.profiles.delete, (_e, id: string) => store.deleteProfile(id));
  ipcMain.handle(IPC.profiles.detectShells, () => detectShells());

  // ---- Snippets ----
  ipcMain.handle(IPC.snippets.list, () => store.listSnippets());
  ipcMain.handle(IPC.snippets.save, (_e, s: SnippetInput) => store.saveSnippet(s));
  ipcMain.handle(IPC.snippets.delete, (_e, id: string) => store.deleteSnippet(id));

  // ---- Host keys ----
  ipcMain.handle(IPC.hostKeys.list, async () => {
    await hostKeys.reloadExternal();
    return hostKeys.list();
  });
  ipcMain.handle(IPC.hostKeys.remove, (_e, host: string, port: number) =>
    hostKeys.remove(host, port),
  );
  ipcMain.handle(
    IPC.hostKeys.respond,
    (_e, requestId: string, decision: HostKeyDecision) =>
      prompter.respond(requestId, decision),
  );

  // ---- Tailscale ----
  ipcMain.handle(IPC.tailscale.status, () => tailscaleStatus());

  // ---- Rede ----
  ipcMain.handle(
    IPC.net.probe,
    (_e, ids: string[]): Promise<ProbeResult[]> => {
      const targets = ids
        .map((id) => store.getConnection(id))
        .filter((c): c is Connection => Boolean(c));
      // Conexões atrás de bastião/ProxyCommand/túnel não são alcançáveis direto:
      // testar a porta delas daria um "offline" falso.
      return mapLimit(targets, 8, (c) =>
        c.ssh?.jumpConnectionId || c.ssh?.proxyCommand || c.rdp?.viaSshConnectionId
          ? Promise.resolve({ id: c.id, reachable: true })
          : probe(c.id, c.host, c.port),
      );
    },
  );
  ipcMain.handle(IPC.net.wake, async (_e, id: string) => {
    const c = store.getConnection(id);
    if (!c?.macAddress) throw new Error("Conexão sem endereço MAC cadastrado.");
    await wakeOnLan(c.macAddress);
  });

  // ---- Túneis ----
  ipcMain.handle(IPC.tunnels.list, (): ActiveTunnel[] => tunnels.list());
  ipcMain.handle(IPC.tunnels.start, async (_e, connectionId: string, tunnelId: string) => {
    const c = store.getConnection(connectionId);
    const spec = c?.ssh?.tunnels?.find((t) => t.id === tunnelId);
    if (!c || !spec) throw new Error("Túnel não encontrado.");
    return tunnels.start(c, spec);
  });
  ipcMain.handle(IPC.tunnels.stop, (_e, id: string) => tunnels.stop(id));

  // ---- Importação ----
  ipcMain.handle(
    IPC.importers.run,
    async (_e, source: ImportSource): Promise<ImportResult> => {
      const items = await readSource(source);
      if (!items) return { imported: 0 };
      return saveImported(store, items);
    },
  );

  // ---- Backup ----
  ipcMain.handle(
    IPC.backup.export,
    async (_e, password: string): Promise<BackupResult> => {
      if (vault.isLocked()) {
        throw new Error("Desbloqueie o cofre antes de exportar.");
      }
      const secrets: Record<string, string> = {};
      for (const ref of secretRefs(store)) {
        if (vault.has(ref)) secrets[ref] = await vault.retrieve(ref);
      }
      const data = store.snapshot();
      const text = encryptBackup(
        {
          exportedAt: new Date().toISOString(),
          appVersion: app.getVersion(),
          data,
          secrets,
        },
        password,
      );
      const win = BrowserWindow.getAllWindows()[0];
      const stamp = new Date().toISOString().slice(0, 10);
      const r = await dialog.showSaveDialog(win!, {
        title: "Salvar backup do Outpost",
        defaultPath: `outpost-backup-${stamp}.outpost`,
        filters: [{ name: "Backup do Outpost", extensions: ["outpost"] }],
      });
      if (r.canceled || !r.filePath) {
        return { connections: 0, secrets: 0 };
      }
      await fs.writeFile(r.filePath, text, "utf8");
      return {
        path: r.filePath,
        connections: data.connections.length,
        secrets: Object.keys(secrets).length,
      };
    },
  );

  ipcMain.handle(
    IPC.backup.import,
    async (_e, password: string): Promise<BackupResult> => {
      if (vault.isLocked()) {
        throw new Error("Desbloqueie o cofre antes de restaurar.");
      }
      const path = await pickFile("Restaurar backup do Outpost", [
        { name: "Backup do Outpost", extensions: ["outpost"] },
      ]);
      if (!path) return { connections: 0, secrets: 0 };
      const payload = decryptBackup<ReturnType<ConnectionStore["snapshot"]>>(
        await fs.readFile(path, "utf8"),
        password,
      );
      for (const [ref, secret] of Object.entries(payload.secrets ?? {})) {
        await vault.store(ref, secret);
      }
      await store.merge(payload.data);
      return {
        path,
        connections: payload.data.connections?.length ?? 0,
        secrets: Object.keys(payload.secrets ?? {}).length,
      };
    },
  );

  // ---- Log de sessão ----
  ipcMain.handle(IPC.sessionLog.start, (_e, id: string, title: string) =>
    logger.start(id, title),
  );
  ipcMain.handle(IPC.sessionLog.stop, (_e, id: string) => logger.stop(id));
  ipcMain.handle(IPC.sessionLog.openFolder, async () => {
    await fs.mkdir(logger.folder, { recursive: true });
    await shell.openPath(logger.folder);
  });

  ipcMain.handle(IPC.app.openExternal, (_e, url: string) => {
    if (/^https:\/\//.test(url)) return shell.openExternal(url);
  });
}
