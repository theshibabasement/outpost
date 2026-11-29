# Outpost — Backlog

Itens a revisar/decidir fora do fluxo principal das fases.

## Empacotamento com módulo nativo (node-pty) — Fase 5

**Contexto:** o terminal local usa `node-pty`, um módulo nativo (compila C++ via node-gyp).

**Impacto no usuário final:** NENHUM. O binário `.node` é compilado na máquina de build e
vai embutido no instalador. Quem instala o Outpost não precisa de Build Tools nem Python.

**Requisito de build (a decidir/garantir):**
- A máquina que gera o instalador precisa ter **VS Build Tools (workload "Desktop
  development with C++")** + **Python 3** para compilar o `node-pty` para o ABI do Electron.
- **Componente individual obrigatório:** "MSVC … C++ x64/x86 **Spectre-mitigated libs**"
  (o `node-pty` define `SpectreMitigation: Spectre` no binding.gyp/winpty.gyp → MSB8040 sem
  ele). Selecionar a versão que casa com o toolset MSVC instalado.
- **Gotcha do ambiente:** se `NoDefaultCurrentDirectoryInExePath` estiver setada, o build do
  winpty falha (`GetCommitHash.bat não reconhecido`). O `npm run rebuild` deve rodar com essa
  variável removida (ou ajustar o ambiente de build/CI).
- O pipeline de empacotamento deve rodar o rebuild nativo antes do `electron-builder`
  (electron-builder faz `install-app-deps`/`npmRebuild` por padrão — confirmar que pega o
  `node-pty` para a versão certa do Electron e arquitetura **x64**).
- **Decisão de CI:** se for buildar em CI (GitHub Actions etc.), o runner precisa das Build
  Tools (runners `windows-latest` já trazem MSVC + Python — provável que funcione direto).
  Validar na Fase 5.
- **Arquitetura:** binário é específico de arquitetura. x64 cobre o caso da empresa; ARM64
  exigiria build separado (provavelmente desnecessário).

**Alternativa (se quisermos zero dependência nativa):** trocar `node-pty` por uma abordagem
sem PTY (pipes via child_process) — mais simples de empacotar, porém terminal local
degradado (sem ConPTY, sem apps full-screen). Hoje: manter `node-pty` com degradação
graciosa (já implementado: se o binário não casar, a aba orienta `npm run rebuild`).

## Integrações futuras

### Coder (remote development environments)

**Já funciona hoje** sem integração dedicada: conexão SSH com ProxyCommand
`coder ssh --stdio <workspace>` (o CLI do Coder autentica pelo login dele). Host pode ser
qualquer texto (o ProxyCommand ignora), usuário o do workspace.

Integração dedicada (proposta):
- Descoberta via `coder list -o json` (mesma abordagem do Tailscale: CLI local, sem token no
  Outpost) — lista workspaces com status (running/stopped) e agentes.
- Importar workspace como conexão SSH já com o ProxyCommand certo (`coder ssh --stdio
  <workspace>.<agente>`).
- Ações: iniciar/parar workspace (`coder start|stop <ws> -y`) antes de conectar, com espera
  pelo agente ficar pronto; abrir apps do workspace (port-forward via `coder port-forward` ou
  túnel SSH do próprio Outpost).
- Status na barra inferior como o do Tailscale.

### Túneis do GCP (IAP)

**Já funciona hoje para SSH**: ProxyCommand
`gcloud compute start-iap-tunnel <vm> 22 --listen-on-stdin --zone=<zona> --project=<proj>`.

Falta para **RDP**: o IAP para RDP expõe uma porta local (`--local-host-port=localhost:<p>`).
Proposta: tipo de rota “Comando de túnel” na conexão RDP (ao lado de “via SSH”): o Outpost
escolhe uma porta livre, roda o comando com `%l` = porta local, espera a porta abrir,
lança o `mstsc` em `127.0.0.1:%l` e mata o processo quando o `mstsc` fecha (mesmo ciclo do RDP
via SSH). Depois, descoberta de VMs via `gcloud compute instances list --format=json`.

## Terminal

- **Painéis divididos (split)** dentro de uma aba — não implementado. Exige mudar o modelo de
  abas para árvore de painéis e o foco de teclado/broadcast por painel.

## Arquivos

- **Painel remoto via SMB com listagem de shares** — hoje “Abrir em Arquivos” autentica e abre
  `\\host\share` no painel local (sem listar os shares do servidor). Listar shares exigiria
  `NetShareEnum` (FFI) ou `net view \\host`.
- **Fila de transferências** com cancelar/pausar — hoje são sequenciais e sem cancelamento.

## Refinamentos de UX (pós-feedback, não bloqueiam fases)

- **Resize dos painéis à esquerda** (sidebar de navegação e rail de grupos com largura
  ajustável por arraste). Persistir a largura escolhida.
- **Recolher/expandir a navegação lateral** (modo compacto só com ícones / ocultar labels).
- **Minimizar para a bandeja** ao fechar a janela (hoje fechar encerra o app; a bandeja é só
  atalho para favoritas e paleta).
- **Validar no Windows real**: CredWriteW via koffi (há fallback para `cmdkey`), atalho global
  `Ctrl+Alt+O` em layouts com AltGr (ABNT2) e detecção de shells/WSL.

## Acessibilidade do drag-and-drop

DnD nativo (grupos/conexões) não é acessível por teclado. Avaliar alternativa por teclado
(menu de contexto "Mover para…" / atalhos) se acessibilidade virar requisito.
