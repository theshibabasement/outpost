# Outpost — Hub de Acesso Remoto (Design / Spec)

> Data: 2026-06-30 · Status: aprovado (design) · Plataforma: Windows

## 1. Objetivo

Um aplicativo desktop para Windows que centraliza o acesso remoto a servidores e
máquinas, com acabamento visual de produto moderno. Inspirado em MobaXterm / Royal TS
na funcionalidade, mas com UI limpa, escura e polida (guiada pela skill `impeccable`).

Três pilares:

1. **Conexões** — salvar, organizar (grupos, tags, favoritos), buscar e conectar com 1
   clique. Suporta **RDP** e **SSH**.
2. **Sessões** — RDP abre o cliente nativo do Windows (`mstsc`); SSH abre um **terminal
   embutido** (xterm.js) em abas dentro do app. Há também **terminal local**
   (PowerShell/cmd) embutido.
3. **Arquivos** — gerenciador de arquivos com painel duplo (local ⇄ remoto) via
   **SFTP**, além de **SMB** (compartilhamentos de rede) e **redirecionamento de drive
   RDP**.

## 2. Escopo

### MVP

- Conexões **RDP**: salvar host/porta/usuário/domínio, resolução, multi-monitor,
  presets de qualidade, redirecionamento de drive/clipboard. Conectar via `mstsc`.
- Conexões **SSH**: terminal embutido (xterm.js), autenticação por senha e por chave.
- **Terminal local**: PowerShell/cmd em abas (node-pty).
- **Transferência de arquivos**:
  - Painel duplo SFTP (local ⇄ remoto): navegar, criar pasta, upload, download,
    renomear, excluir, arrastar e soltar.
  - SMB: navegar `\\host\share` (autenticação via `cmdkey`/`net use` quando preciso).
  - Redirecionamento de drive RDP (flag no `.rdp`).
- **Organização**: grupos/pastas de conexões, tags, favoritos, busca rápida.
- **Cofre de credenciais**: senhas cifradas com DPAPI (Electron `safeStorage`);
  senha-mestra opcional para cifrar o cofre inteiro.
- **Produtividade**: histórico de conexões, conectar com 1 clique, presets de
  resolução/qualidade, multi-monitor.
- **Importar**: arquivos `.rdp` existentes e conexões do `mstsc`.

### Fora do MVP (YAGNI — futuro)

- Sessão RDP embutida no app (ActiveX `mstscax`).
- Multiplataforma (macOS/Linux).
- Sync em nuvem / compartilhamento em equipe.
- Túneis / port-forwarding avançado, jump hosts encadeados.
- VNC / Telnet / serial.
- Gravação de sessão, automação de macros.

## 3. Stack

| Camada | Tecnologia |
|---|---|
| Shell desktop | **Electron** (`contextIsolation: true`, `nodeIntegration: false`, preload, IPC tipado) |
| Build | **Vite** + **electron-vite** |
| UI | **React + TypeScript + Tailwind** + Radix primitives |
| Estado | Zustand (leve) |
| Terminal | **xterm.js** + addons (fit, search, web-links) |
| SSH / SFTP | **ssh2** |
| PTY local | **node-pty** |
| Credenciais | Electron **`safeStorage`** (DPAPI no Windows) + scrypt para senha-mestra |
| RDP | gera `.rdp` + `cmdkey` para credencial + `spawn mstsc.exe` |
| Persistência | JSON cifrado em `app.getPath('userData')` (sem servidor, sem banco no MVP) |
| Empacotamento | electron-builder (instalador NSIS para Windows) |
| Testes | Vitest (unidade dos serviços do main) |

Decisão de runtime: **Electron** (e não Tauri) porque o núcleo funcional é SSH/SFTP +
terminal, onde o ecossistema Node (`ssh2`, `xterm.js`, `node-pty`) é o mais maduro e
confiável. Tamanho do binário (~150 MB) é irrelevante para uma ferramenta interna.

## 4. Arquitetura

Três processos isolados por responsabilidade, comunicando por IPC tipado.

```
┌─────────────────────────── renderer (React) ───────────────────────────┐
│  Telas: Conexões · Terminal · Arquivos · Configurações                  │
│  Design system próprio · Zustand · xterm.js                             │
└───────────────▲─────────────────────────────────────────────▲──────────┘
                │ window.api (apenas APIs explícitas)           │ eventos
┌───────────────┴───────────────── preload ─────────────────────┴─────────┐
│  contextBridge.exposeInMainWorld('api', { ... })  — ponte segura        │
└───────────────▲─────────────────────────────────────────────────────────┘
                │ ipcMain.handle / webContents.send
┌───────────────┴───────────────── main (Node) ───────────────────────────┐
│  ConnectionStore   — CRUD de conexões/grupos/tags + cripto              │
│  CredentialVault   — safeStorage/DPAPI + senha-mestra (scrypt)          │
│  RdpLauncher       — monta .rdp + cmdkey + spawn mstsc                  │
│  SshService        — sessões ssh2 + shell/PTY → stream p/ terminal      │
│  SftpService       — list/mkdir/upload/download/rename/remove           │
│  LocalPtyService   — node-pty (PowerShell/cmd)                          │
│  SmbService        — net use / acesso a \\host\share                    │
│  RdpImporter       — parse de arquivos .rdp e do registro do mstsc      │
└──────────────────────────────────────────────────────────────────────────┘
```

**Princípios de fronteira**: o renderer nunca acessa `fs`/Node diretamente — tudo via
IPC. Cada serviço do main é testável isoladamente (sem UI). APIs expostas no preload são
explícitas e mínimas (sem `remote`, sem expor `ipcRenderer` cru).

### Camadas de IPC (exemplos de canais)

- `connections:list|get|save|delete`, `groups:save|delete`
- `vault:unlock|set-master|store|retrieve`
- `rdp:connect`, `rdp:import`
- `ssh:open|write|resize|close` + evento `ssh:data`
- `pty:open|write|resize|close` + evento `pty:data`
- `sftp:list|mkdir|upload|download|rename|remove|stat`
- `smb:list`

## 5. Modelo de dados

```ts
type Protocol = 'rdp' | 'ssh';

interface Connection {
  id: string;
  name: string;
  protocol: Protocol;
  host: string;
  port: number;              // 3389 (rdp) | 22 (ssh) por padrão
  username?: string;
  domain?: string;           // rdp
  groupId?: string;
  tags: string[];
  favorite: boolean;
  credentialRef?: string;    // ponteiro para o cofre (nunca a senha em si)
  rdp?: RdpOptions;          // resolução, multimon, redirects, qualidade
  ssh?: SshOptions;          // authMethod, privateKeyRef, keepalive
  lastConnectedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Group { id: string; name: string; parentId?: string; order: number; }

interface RdpOptions {
  resolution: 'fit' | 'fullscreen' | { w: number; h: number };
  multiMonitor: boolean;
  redirectDrives: boolean;
  redirectClipboard: boolean;
  quality: 'auto' | 'low' | 'medium' | 'high';
}

interface SshOptions {
  authMethod: 'password' | 'key' | 'agent';
  privateKeyRef?: string;    // ponteiro para o cofre
  keepAliveSeconds?: number;
}
```

Persistência: `connections.json` (sem senhas) + cofre cifrado separado. Senhas/chaves
**nunca** são escritas em texto plano.

## 6. Segurança

- Senhas e chaves cifradas com `safeStorage` (DPAPI, atrelado ao usuário Windows).
- Senha-mestra **opcional**: deriva chave via scrypt e cifra o cofre inteiro; sem ela,
  protege apenas DPAPI.
- RDP: injeta credencial com `cmdkey /generic:TERMSRV/<host>` imediatamente antes de
  lançar o `mstsc` e a remove logo após (evita senha em texto no `.rdp`).
- `contextIsolation: true`, `nodeIntegration: false`, CSP restritiva no renderer.
- Validação de entrada em todos os canais IPC (host/porta/caminhos).

## 7. Fluxos principais

**Conectar RDP**: usuário clica → main lê conexão → resolve credencial do cofre →
`cmdkey` add → escreve `.rdp` temporário com opções → `spawn mstsc <arquivo>` → ao
fechar, `cmdkey` delete + apaga `.rdp` → registra `lastConnectedAt`.

**Conectar SSH**: usuário clica → `SshService.open` (ssh2) → abre shell/PTY → stream
`ssh:data` para o xterm.js no renderer; teclado do xterm → `ssh:write`. Resize propaga
dimensões.

**Transferir arquivo (SFTP)**: painel duplo; ações chamam `sftp:*`; progresso de
upload/download via eventos; drag-and-drop entre painéis.

## 8. Direção visual (detalhada com `impeccable`)

- Tema escuro por padrão (cara de ferramenta de operador), com tema claro opcional.
- Densidade informacional alta, porém respirável; tipografia com hierarquia forte.
- Um acento de cor; micro-interações sóbrias (sem animações gratuitas).
- Cards de conexão com status, protocolo e última conexão.
- Sidebar de navegação (Conexões / Terminal / Arquivos / Config) + árvore de grupos.
- Evitar "dashboard genérico de template": layout e componentes próprios.

## 9. Critérios de aceitação (MVP)

1. Criar, editar, agrupar, marcar favorito e buscar conexões RDP e SSH.
2. Conectar RDP abrindo `mstsc` com as opções configuradas, sem expor senha em texto.
3. Abrir sessão SSH com terminal embutido funcional (senha e chave).
4. Abrir terminal local (PowerShell/cmd) em abas.
5. Navegar e transferir arquivos via SFTP (criar pasta, upload, download, renomear,
   excluir), com painel duplo.
6. Acessar compartilhamento SMB e ativar redirecionamento de drive RDP.
7. Senhas cifradas (DPAPI), com senha-mestra opcional.
8. Importar arquivos `.rdp` existentes.
9. UI escura, coesa e polida (sem "AI slop"), validada pela skill `impeccable`.

## 10. Riscos e mitigações

- **Credencial do RDP**: técnica `cmdkey` é a forma suportada de pré-autenticar `mstsc`.
  Garantir limpeza mesmo em falha/crash (cleanup no `app` quit).
- **node-pty / build nativo**: dependências nativas exigem rebuild para a versão do
  Electron (electron-rebuild no pipeline).
- **ssh2 com hosts legados**: lidar com algoritmos antigos (configurável por conexão).
- **Segurança Electron**: manter `contextIsolation` e CSP; nunca expor `ipcRenderer` cru.

## 11. Nome

Nome de trabalho/produto: **Outpost**.
