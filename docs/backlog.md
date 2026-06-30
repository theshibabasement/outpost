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

## Arquivos

- **Transferência de pastas (recursiva)** no SFTP — hoje só arquivos. Implementar walk +
  mkdir + transferência por arquivo.
- **Painel duplo via SMB para hosts RDP/Windows** — o lado remoto poderia falar SMB
  (`\\host\share`) com autenticação `net use` e listagem de shares, espelhando o painel SFTP.
  Hoje o essencial já é coberto por: redirecionamento de disco RDP (`\\tsclient`), área de
  transferência, e navegação UNC no painel local. Logo, **baixa prioridade / YAGNI**.

## Refinamentos de UX (pós-feedback, não bloqueiam fases)

- **Resize dos painéis à esquerda** (sidebar de navegação e rail de grupos com largura
  ajustável por arraste). Persistir a largura escolhida.
- **Recolher/expandir a navegação lateral** (modo compacto só com ícones / ocultar labels).
- **Repensar a status bar "Backend conectado"** — é um medidor interno herdado da Fase 0 e
  não significa nada para o usuário final (NÃO há serviço separado; é o processo principal do
  Electron). Opções: ocultar, ou repurposar para algo útil (nº de conexões / sessões ativas).
- **RDP: escolher quais discos redirecionar** — hoje é tudo-ou-nada (`drivestoredirect:s:*`).
  Dá para especificar drives (`drivestoredirect:s:C:\;D:\`). Marcado **YAGNI** pelo próprio
  usuário; baixa prioridade.

## Acessibilidade do drag-and-drop

DnD nativo (grupos/conexões) não é acessível por teclado. Avaliar alternativa por teclado
(menu de contexto "Mover para…" / atalhos) se acessibilidade virar requisito.
