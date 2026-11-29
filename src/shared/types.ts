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
  /**
   * Discos a redirecionar quando `redirectDrives` está ligado (ex.: ["C:", "D:"]).
   * Vazio/ausente = todos.
   */
  drives?: string[];
  /**
   * Conexão SSH usada como túnel: o app abre um port forward local até o host RDP
   * por ela e lança o mstsc em 127.0.0.1:<porta efêmera>.
   */
  viaSshConnectionId?: string;
  /** Compartilhamento SMB aberto por "Abrir no Explorer" (padrão: C$). */
  smbShare?: string;
  /** Modo administrativo (/admin): conecta à sessão de console. */
  admin?: boolean;
}

/**
 * - password/key/agent: como no OpenSSH.
 * - tailscale: Tailscale SSH — o tailnet autentica; o cliente só oferece "none".
 */
export type SshAuthMethod = "password" | "key" | "agent" | "tailscale";

export type TunnelKind = "local" | "dynamic";

/** Port forward salvo numa conexão SSH. */
export interface TunnelSpec {
  id: string;
  name?: string;
  kind: TunnelKind;
  /** Porta em 127.0.0.1. 0 = efêmera (escolhida pelo SO). */
  localPort: number;
  /** Destino visto a partir do servidor SSH (só `local`). */
  remoteHost?: string;
  remotePort?: number;
  /** Abre junto com o terminal SSH desta conexão. */
  autoStart?: boolean;
}

export interface SshOptions {
  authMethod: SshAuthMethod;
  privateKeyRef?: string;
  /** Caminho de origem da chave importada — só para exibir na UI. */
  privateKeyPath?: string;
  keepAliveSeconds?: number;
  /** Conexão SSH usada como bastião (equivalente ao ProxyJump). */
  jumpConnectionId?: string;
  /**
   * Comando cujo stdin/stdout vira o transporte (equivalente ao ProxyCommand).
   * Aceita %h (host), %p (porta) e %r (usuário). Cobre `coder ssh --stdio`,
   * `gcloud compute start-iap-tunnel ... --listen-on-stdin`, `cloudflared` etc.
   */
  proxyCommand?: string;
  tunnels?: TunnelSpec[];
  /** Reconecta sozinho quando a sessão cai sem o usuário fechar. */
  autoReconnect?: boolean;
  /** Diretório inicial e comandos ao abrir — atalho para um perfil embutido. */
  startDir?: string;
  startupCommands?: string[];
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
  /**
   * Identidade reutilizável. Quando presente, usuário, domínio e credencial vêm
   * dela (e não dos campos desta conexão).
   */
  identityId?: string;
  /** Anotações livres (runbook, contatos, portas). */
  notes?: string;
  /** MAC para Wake-on-LAN (AA:BB:CC:DD:EE:FF). */
  macAddress?: string;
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

export type IdentityKind = "password" | "key";

/**
 * Credencial nomeada compartilhada por várias conexões ("DOMINIO\admin" em 30
 * servidores): troca-se a senha uma vez só.
 */
export interface Identity {
  id: string;
  name: string;
  username: string;
  domain?: string;
  kind: IdentityKind;
  credentialRef?: string;
  /** Caminho de origem da chave importada — só para exibir na UI. */
  keyPath?: string;
  createdAt: string;
  updatedAt: string;
}

export type IdentityInput = Omit<Identity, "id" | "createdAt" | "updatedAt"> & {
  id?: string;
};

export interface SaveIdentityPayload {
  identity: IdentityInput;
  secret?: string;
  keyPath?: string;
  passphrase?: string;
}

export type ProfileKind = "local" | "ssh";

/** Perfil de terminal: o que abrir, onde começar e o que rodar ao abrir. */
export interface TerminalProfile {
  id: string;
  name: string;
  kind: ProfileKind;
  /** ssh: conexão de onde vêm host, credencial, bastião etc. */
  connectionId?: string;
  /** local: executável do shell (pwsh.exe, cmd.exe, wsl.exe, bash.exe…). */
  shell?: string;
  args?: string[];
  /** Diretório inicial (local: caminho do Windows; ssh: caminho remoto). */
  cwd?: string;
  env?: Record<string, string>;
  /** Comandos executados, em ordem, assim que o shell abre. */
  startup?: string[];
  /** Cor de destaque da aba (hex). */
  color?: string;
  /** Perfil aberto pelo botão "+" da barra de abas. */
  isDefault?: boolean;
}

export type TerminalProfileInput = Omit<TerminalProfile, "id"> & { id?: string };

/** Shell detectado na máquina, oferecido ao criar perfis locais. */
export interface DetectedShell {
  name: string;
  shell: string;
  args?: string[];
}

/** Comando salvo. `{{nome}}` vira um campo pedido na hora de enviar. */
export interface Snippet {
  id: string;
  name: string;
  command: string;
  description?: string;
}

export type SnippetInput = Omit<Snippet, "id"> & { id?: string };

// ---- Host keys SSH ----

export interface KnownHost {
  host: string;
  port: number;
  keyType: string;
  /** SHA256:<base64> como o OpenSSH mostra. */
  fingerprint: string;
  addedAt: string;
  /** Veio do ~/.ssh/known_hosts (somente leitura). */
  external?: boolean;
}

export interface HostKeyPrompt {
  requestId: string;
  host: string;
  port: number;
  keyType: string;
  fingerprint: string;
  /** unknown: primeiro contato; changed: chave diferente da salva (possível MITM). */
  status: "unknown" | "changed";
  knownFingerprint?: string;
}

export type HostKeyDecision = "reject" | "accept-once" | "accept-save";

// ---- Tailscale ----

export interface TailscalePeer {
  id: string;
  hostName: string;
  /** Nome MagicDNS sem o ponto final. */
  dnsName: string;
  ips: string[];
  os: string;
  online: boolean;
  self?: boolean;
  tags?: string[];
  sshEnabled?: boolean;
}

export interface TailscaleStatus {
  installed: boolean;
  running: boolean;
  backendState?: string;
  tailnet?: string;
  self?: TailscalePeer;
  peers: TailscalePeer[];
  error?: string;
}

// ---- Rede ----

export interface ProbeResult {
  id: string;
  reachable: boolean;
  latencyMs?: number;
}

// ---- Túneis ----

export interface ActiveTunnel {
  id: string;
  connectionId: string;
  connectionName: string;
  spec: TunnelSpec;
  /** Porta local efetiva (resolvida quando a spec pede 0). */
  localPort: number;
  /** Túnel aberto internamente para um RDP via SSH. */
  forRdp?: boolean;
}

// ---- Importação / backup ----

export type ImportSource = "ssh-config" | "putty" | "winscp" | "mremoteng";

export interface BackupResult {
  path?: string;
  connections: number;
  secrets: number;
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
  /** Itens ignorados (duplicados ou sem host). */
  skipped?: number;
}

export interface SshOpenPayload {
  id: string;
  connectionId: string;
  /** Sobrepõe o diretório/comandos iniciais da conexão (perfil SSH). */
  cwd?: string;
  startup?: string[];
  cols: number;
  rows: number;
}

export interface PtyOpenPayload {
  id: string;
  shell?: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  startup?: string[];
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
