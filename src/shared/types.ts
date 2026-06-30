// Tipos de domínio compartilhados entre main, preload e renderer.

export type Protocol = "rdp" | "ssh";

export type RdpResolution = "fit" | "fullscreen" | { w: number; h: number };
export type RdpQuality = "auto" | "low" | "medium" | "high";

export interface RdpOptions {
  resolution: RdpResolution;
  multiMonitor: boolean;
  redirectDrives: boolean;
  redirectClipboard: boolean;
  quality: RdpQuality;
}

export type SshAuthMethod = "password" | "key" | "agent";

export interface SshOptions {
  authMethod: SshAuthMethod;
  privateKeyRef?: string;
  keepAliveSeconds?: number;
}

export interface Connection {
  id: string;
  name: string;
  protocol: Protocol;
  host: string;
  port: number;
  username?: string;
  domain?: string;
  groupId?: string;
  tags: string[];
  favorite: boolean;
  /** Ponteiro para o segredo no cofre — nunca a senha em si. */
  credentialRef?: string;
  rdp?: RdpOptions;
  ssh?: SshOptions;
  lastConnectedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Group {
  id: string;
  name: string;
  parentId?: string;
  order: number;
}

export const DEFAULT_RDP_OPTIONS: RdpOptions = {
  resolution: "fit",
  multiMonitor: false,
  redirectDrives: false,
  redirectClipboard: true,
  quality: "auto",
};

export const DEFAULT_SSH_OPTIONS: SshOptions = {
  authMethod: "password",
  keepAliveSeconds: 30,
};

export const DEFAULT_PORT: Record<Protocol, number> = {
  rdp: 3389,
  ssh: 22,
};
