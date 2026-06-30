# Outpost

Hub de acesso remoto para Windows — **RDP**, **SSH** (terminal embutido), **terminal local**
e **transferência de arquivos** (SFTP/SMB), com visual moderno de console de operador.

> Desktop app em Electron. Sem servidor/serviço separado: tudo roda no próprio app.

## Recursos

- **Conexões** RDP e SSH: salvar, organizar (grupos, tags, favoritos), buscar, filtrar por
  protocolo, importar `.rdp`. Drag-and-drop de conexões para grupos.
- **RDP** via cliente nativo (`mstsc`) com credencial pré-injetada (`cmdkey`) — sem senha em
  texto no `.rdp`. Opções de resolução, multimonitor, redirecionamento de disco/clipboard.
- **SSH/terminal** embutido (xterm.js + ssh2), abas reordenáveis por arraste. Suporta senha
  (inclui `keyboard-interactive`/PAM) e chave. **Terminal local** (PowerShell/cmd) via node-pty.
- **Arquivos**: painel duplo local ⇄ remoto (SFTP), criar pasta, renomear, excluir, e
  transferir por arraste com barra de progresso. Caminhos UNC/SMB no painel local.
- **Cofre de credenciais**: senhas cifradas com **DPAPI** (`safeStorage`) + senha-mestra
  opcional (scrypt + AES-256-GCM). Gerenciado na aba Configurações.

## Desenvolvimento

```bash
npm install
npm run dev        # abre o app em modo dev (HMR)
npm test           # testes (Vitest)
npm run typecheck  # checagem de tipos
```

Stack: Electron · electron-vite · React + TypeScript · Tailwind · Zustand · xterm.js · ssh2 ·
node-pty · Vitest. Design system em `docs/design/outpost-design-system.md`.

## Build do instalador

```bash
npm run rebuild    # compila o node-pty para o ABI do Electron (ver pré-requisitos abaixo)
npm run dist       # gera dist/Outpost Setup <versao>.exe (instalador NSIS)
```

O usuário final **não** precisa de nada disso — o instalador embute o binário nativo.

### Pré-requisitos do `npm run rebuild` (apenas na máquina de build)

O terminal local usa `node-pty` (módulo nativo). Para compilá-lo:

1. **Visual Studio Build Tools** com a workload **"Desktop development with C++"** + **Python 3**.
2. Se a variável de ambiente `NoDefaultCurrentDirectoryInExePath` estiver definida, remova-a
   para o build (`Remove-Item Env:NoDefaultCurrentDirectoryInExePath`) — o build do winpty
   falha com ela presente.

O requisito de "Spectre-mitigated libs" do node-pty é contornado por um patch aplicado
automaticamente (`patches/node-pty+*.patch` via `patch-package` no `postinstall`), então o
build funciona em qualquer toolset/CI. Detalhes em `docs/backlog.md`.

## Documentação

- `docs/specs/` — spec/design da feature.
- `docs/plans/` — plano de implementação por fases.
- `docs/design/outpost-design-system.md` — marca, logo e design system.
- `docs/backlog.md` — itens futuros e decisões.
