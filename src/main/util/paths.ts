import { app } from "electron";
import { join } from "node:path";

export function userDataDir(): string {
  return app.getPath("userData");
}

export function connectionsPath(): string {
  return join(userDataDir(), "connections.json");
}

export function vaultPath(): string {
  return join(userDataDir(), "vault.json");
}

/** Diretório temporário do app para arquivos .rdp efêmeros. */
export function tempDir(): string {
  return join(app.getPath("temp"), "outpost");
}

export function knownHostsPath(): string {
  return join(userDataDir(), "known_hosts.json");
}

export function sessionLogsDir(): string {
  return join(userDataDir(), "logs");
}
