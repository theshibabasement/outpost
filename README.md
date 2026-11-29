<div align="center">

# Outpost

**Hub de acesso remoto para Windows** — RDP, SSH, terminal local e transferência de arquivos
em um único app, com visual de console de operador.

[![Release](https://img.shields.io/github/v/release/theshibabasement/outpost?label=release&color=0ea5e9)](https://github.com/theshibabasement/outpost/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/theshibabasement/outpost/total?color=22c55e)](https://github.com/theshibabasement/outpost/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Windows](https://img.shields.io/badge/plataforma-Windows%2010%2F11-0078d4)](https://github.com/theshibabasement/outpost/releases/latest)
[![CI](https://github.com/theshibabasement/outpost/actions/workflows/ci.yml/badge.svg)](https://github.com/theshibabasement/outpost/actions/workflows/ci.yml)

</div>

> Desktop app em Electron. Sem servidor nem serviço separado: tudo roda no próprio app, os
> dados ficam na máquina do usuário e as senhas no cofre cifrado por DPAPI.

## Instalação

Baixe o instalador em **[Releases](https://github.com/theshibabasement/outpost/releases/latest)**
(`Outpost Setup <versão>.exe`) e execute. Requer **Windows 10 ou 11**.

O app verifica atualizações nas Releases ao abrir, baixa em segundo plano e instala ao fechar —
sem passo manual. Suas conexões e o cofre ficam em `%APPDATA%/Outpost` e sobrevivem a upgrades.

## Recursos

- **Conexões** RDP e SSH: salvar, organizar (grupos, tags, favoritos), buscar, filtrar por
  protocolo, notas, Wake-on-LAN e indicador de porta alcançável. Importa `.rdp`, OpenSSH
  (`~/.ssh/config`), PuTTY, WinSCP e mRemoteNG. **Identidades** compartilham uma credencial entre
  várias conexões.
- **Paleta de comandos** (`Ctrl+K`, ou `Ctrl+Alt+O` de qualquer lugar do Windows) e ícone na
  bandeja com as favoritas.
- **RDP** via cliente nativo (`mstsc`) com credencial pré-injetada no Gerenciador de Credenciais
  — sem senha em texto no `.rdp`. Resolução, multimonitor, `/admin`, redirecionamento de discos
  (todos ou só alguns) e clipboard (inclui copiar/colar arquivos). **Abrir no Explorer** e
  **Abrir em Arquivos** acessam `\\host\C$` (ou outro compartilhamento) com a mesma credencial.
  **RDP via SSH** passa por um bastião.
- **SSH/terminal** embutido (xterm.js + ssh2): senha (inclui `keyboard-interactive`/PAM),
  **chave privada** (de `~/.ssh` ou qualquer caminho, com passphrase), agente SSH e **Tailscale
  SSH**. **Verificação de host key** com confirmação da impressão digital. **Bastião
  (ProxyJump)**, **ProxyCommand** e **túneis** local (-L) e SOCKS5 (-D).
- **Perfis de terminal** locais (PowerShell 7, Windows PowerShell, cmd, Git Bash, WSL) e SSH, com
  pasta inicial, variáveis e comandos ao abrir. Snippets com variáveis, broadcast para várias
  abas, busca no histórico, gravação da sessão e reconexão automática.
- **Tailscale**: lista os dispositivos do tailnet pelo app instalado (sem chave de API) e importa
  com um clique.
- **Arquivos**: painel duplo local ⇄ remoto (SFTP), pastas inteiras, editar arquivo remoto no
  editor padrão (reenvia ao salvar), caminhos UNC/SMB no painel local.
- **Cofre de credenciais**: DPAPI (`safeStorage`) + senha-mestra opcional (scrypt +
  AES-256-GCM) com bloqueio automático. **Backup cifrado** para levar tudo a outra máquina.

## Desenvolvimento

```bash
npm install
npm run dev        # abre o app em modo dev (HMR)
npm test           # testes (Vitest)
npm run typecheck  # checagem de tipos
```

Stack: Electron · electron-vite · React + TypeScript · Tailwind · Zustand · xterm.js · ssh2 ·
node-pty · Vitest. Design system em `docs/design/outpost-design-system.md`.

Antes de abrir um PR, leia o **[CONTRIBUTING.md](CONTRIBUTING.md)**.

## Build do instalador

```bash
npm run rebuild    # compila o node-pty para o ABI do Electron (ver pré-requisitos abaixo)
npm run dist       # gera dist/Outpost Setup <versao>.exe (instalador NSIS)
```

O usuário final **não** precisa de nada disso — o instalador embute o binário nativo.

### Publicar uma nova versão

1. Bump do `version` no `package.json` (única fonte: nome do instalador, `app.getVersion()`
   e a versão exibida na UI vêm dele) e atualize o `CHANGELOG.md`.
2. Commit + tag: `git tag v<versao> && git push origin main --tags`.
3. O workflow **release** builda no runner Windows e publica o instalador, o `.blockmap` e o
   `latest.yml` na Release da tag.

Alternativa manual, a partir da sua máquina: `GH_TOKEN=$(gh auth token) npm run dist:publish`
cria a Release como *draft*; publique com
`gh release edit v<versao> --draft=false --latest`. Use **um caminho ou o outro** — se a
Release da tag já existir publicada, a execução do workflow tenta subir os mesmos assets e
falha.

O `latest.yml` é o que o `electron-updater` lê — Release sem ele não atualiza ninguém.

O instalador **atualiza no lugar**: mesmo `appId` (`com.outpost.app`) e mesmo `productName`,
então o NSIS reaproveita o diretório da instalação anterior e os atalhos, sem instalar lado a
lado. Alterar `appId`/`productName` quebraria isso — nova versão viraria segunda instalação.

Dados do usuário ficam em `%APPDATA%/Outpost` (`connections.json`, `vault.json`,
`known_hosts.json`, `logs/`), fora do
diretório de instalação, e sobrevivem a upgrade e desinstalação
(`nsis.deleteAppDataOnUninstall: false`). Se uma build antiga encontrar arquivo escrito por
uma versão mais nova (schema futuro), ela renomeia para `<arquivo>.v<n>.bak` e começa vazia
em vez de sobrescrever — nada de perda silenciosa de credenciais.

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

Índice completo em **[docs/README.md](docs/README.md)**.

- `docs/specs/` — spec/design das features.
- `docs/plans/` — plano de implementação por fases.
- `docs/design/outpost-design-system.md` — marca, logo e design system.
- `docs/backlog.md` — itens futuros e decisões.
- `CHANGELOG.md` — o que mudou em cada versão.
- `SECURITY.md` — como reportar vulnerabilidade e como as credenciais são tratadas.

## Licença

[MIT](LICENSE) © jsgabriel
