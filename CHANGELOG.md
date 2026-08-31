# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versionamento
conforme [SemVer](https://semver.org/lang/pt-BR/).

## [Não publicado]

## [0.2.0] — 2026-08-31

### Adicionado

- **SSH com chave privada**: importação direta de `~/.ssh` (lista as chaves do
  diretório) ou de qualquer caminho pelo seletor de arquivos, com campo de passphrase.
  A chave é lida no processo principal e guardada cifrada no cofre; o renderer só
  conhece o caminho. Chave e passphrase são validadas no salvamento, então erro de
  passphrase aparece na hora, não na conexão.

## [0.1.0] — 2026-08-17

Primeira release pública.

### Adicionado

- **Conexões**: cadastro de RDP e SSH com grupos, tags, favoritos, busca, filtro por protocolo,
  importação de `.rdp` e drag-and-drop de conexões entre grupos.
- **RDP** pelo cliente nativo (`mstsc`) com credencial injetada via `cmdkey` — sem senha em
  texto no `.rdp`. Resolução, multimonitor e redirecionamentos configuráveis.
- **SSH e terminal local** embutidos (xterm.js + ssh2 + node-pty), abas reordenáveis por
  arraste, autenticação por senha (incluindo `keyboard-interactive`/PAM) e por chave.
- **Terminal**: menu de contexto (copiar, colar, selecionar tudo, limpar) e atalhos
  `Ctrl+Shift+C`, `Ctrl+Shift+V` e `Shift+Insert`, com clipboard mediado pelo processo
  principal.
- **Arquivos**: painel duplo local ⇄ remoto (SFTP) com criar pasta, renomear, excluir e
  transferência por arraste com progresso; caminhos UNC/SMB no painel local.
- **Cofre de credenciais** com DPAPI (`safeStorage`) e senha-mestra opcional
  (scrypt + AES-256-GCM), gerenciado na tela Configurações.
- **Instalador NSIS** (electron-builder) que atualiza no lugar, preservando
  `%APPDATA%/Outpost`.
- **Atualização automática** pelas Releases do GitHub (electron-updater): checa ao abrir, baixa
  em segundo plano e instala ao sair.

### Segurança

- Arquivo de dados ou cofre escrito por versão mais nova do app é preservado como
  `<arquivo>.v<n>.bak` em vez de sobrescrito, evitando perda silenciosa de credenciais em
  downgrade de instalador.

[Não publicado]: https://github.com/theshibabasement/outpost/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/theshibabasement/outpost/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/theshibabasement/outpost/releases/tag/v0.1.0
