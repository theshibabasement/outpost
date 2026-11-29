# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versionamento
conforme [SemVer](https://semver.org/lang/pt-BR/).

## [Não publicado]

## [0.3.0] — 2026-11-29

### Segurança

- **Verificação de host key SSH** em todas as conexões (terminal, SFTP, túneis e bastiões).
  Antes o app aceitava qualquer servidor, o que permitia MITM. Primeiro contato pede
  confirmação da impressão digital; chave trocada é bloqueada. Hosts do `~/.ssh/known_hosts`
  são aceitos. Gerencie em Configurações → Hosts SSH conhecidos.
- Credencial do RDP gravada via `CredWriteW` (sem senha no argv do `cmdkey`) e com
  persistência de sessão do Windows; `cmdkey` fica como fallback.
- Cofre com senha-mestra **bloqueia sozinho** ao travar o Windows, ao suspender ou após 15 min
  sem uso.

### Adicionado

- **Perfis de terminal** locais e SSH: shell (PowerShell 7, Windows PowerShell, cmd, Git Bash e
  distribuições WSL detectados), argumentos, pasta inicial, variáveis de ambiente, comandos ao
  abrir, cor da aba e perfil padrão do botão “+”. Conexões SSH também aceitam pasta e comandos
  iniciais próprios.
- **Tailscale**: lista os dispositivos do tailnet pelo CLI local (sem chave de API), importa
  Windows como RDP e o resto como SSH, mostra status na barra inferior e suporta
  **Tailscale SSH** (autenticação sem senha pelo tailnet).
- **Arquivos em hosts RDP**: “Abrir no Explorer” (`\\host\C$` ou compartilhamento
  configurado) e “Abrir em Arquivos” (SMB no painel local), autenticados com a credencial da
  conexão. Escolha de quais discos redirecionar e modo `/admin`.
- **Identidades**: credenciais nomeadas compartilhadas por várias conexões.
- **Bastião (ProxyJump)** e **ProxyCommand** para SSH — cobre `coder ssh --stdio`,
  `gcloud compute start-iap-tunnel --listen-on-stdin`, `cloudflared` etc.
- **Túneis SSH**: port forward local (-L) e SOCKS5 (-D), salvos por conexão, com abertura
  automática junto do terminal; **RDP via SSH** abre um túnel efêmero e lança o `mstsc` por ele.
- **Paleta de comandos** (`Ctrl+K`; `Ctrl+Alt+O` de qualquer lugar do Windows) e **ícone na
  bandeja** com as favoritas.
- **Terminal**: snippets com variáveis `{{nome}}`, broadcast para todas as abas, busca no
  histórico (`Ctrl+Shift+F`), gravação da sessão em arquivo, links clicáveis, reabrir sessão e
  reconexão automática opcional.
- **Arquivos**: transferência de pastas inteiras e edição de arquivo remoto no editor padrão,
  com reenvio a cada salvamento.
- **Importação** do OpenSSH (`~/.ssh/config`, com ProxyJump), PuTTY, WinSCP e mRemoteNG.
- **Backup cifrado** (`.outpost`) com conexões, grupos, identidades, perfis, snippets e
  segredos, para levar a outra máquina.
- Teste de porta (indicador online/offline na lista), **Wake-on-LAN** e **notas** por conexão.
- Barra inferior mostra sessões abertas, túneis ativos e o Tailscale.

### Corrigido

- SFTP com chave protegida por passphrase falhava: a passphrase não era repassada.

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

[Não publicado]: https://github.com/theshibabasement/outpost/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/theshibabasement/outpost/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/theshibabasement/outpost/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/theshibabasement/outpost/releases/tag/v0.1.0
