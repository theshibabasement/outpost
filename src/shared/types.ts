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
  /** Caminho de origem da chave importada — só para exibir na UI. */
  privateKeyPath?: string;
  keepAliveSeconds?: number;
}

/** Chave privada encontrada no disco. Nunca carrega o conteúdo da chave. */
export interface SshKeyInfo {
  name: string;
  path: string;
  /** Protegida por passphrase. */
  encrypted: boolean;
  /** Tipo reportado pelo ssh2 (ssh-rsa, ssh-ed25519…); vazio se cifrada. */
  type: string;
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

// ---- Tipos de entrada / payloads de IPC ----

export type ConnectionInput = Omit<
  Connection,
  "id" | "createdAt" | "updatedAt"
> & {
  id?: string;
};

export type GroupInput = Omit<Group, "id"> & { id?: string };

export interface SaveConnectionPayload {
  connection: ConnectionInput;
  /** Senha em claro a guardar no cofre; ausente = não alterar a credencial. */
  secret?: string;
  /**
   * Caminho da chave privada a importar. O conteúdo é lido no main e vai direto
   * ao cofre — o renderer manda só o caminho, nunca vê a chave.
   */
  keyPath?: string;
  /** Passphrase da chave privada; guardada no cofre ao lado dela. */
  passphrase?: string;
}

export interface VaultStatus {
  /** DPAPI disponível neste SO/usuário. */
  available: boolean;
  hasMaster: boolean;
  locked: boolean;
}

export interface ImportResult {
  imported: number;
}

export interface SshOpenPayload {
  id: string;
  connectionId: string;
  cols: number;
  rows: number;
}

export interface PtyOpenPayload {
  id: string;
  shell?: string;
  cols: number;
  rows: number;
}

export interface PtyStatus {
  available: boolean;
  reason: string | null;
}

// ---- Arquivos (SFTP / fs local) ----

export type FileKind = "dir" | "file" | "link";

export interface FileEntry {
  name: string;
  path: string;
  kind: FileKind;
  size: number;
  /** ISO; ausente quando indisponível. */
  modified?: string;
}

export interface DirListing {
  path: string;
  entries: FileEntry[];
}

export interface SftpOpenResult {
  /** Diretório inicial (home) resolvido no servidor. */
  home: string;
}

export interface TransferProgress {
  transferred: number;
  total: number;
}
