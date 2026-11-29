# Política de segurança

## Reportando uma vulnerabilidade

**Não abra issue pública.** Use
[Security → Report a vulnerability](https://github.com/theshibabasement/outpost/security/advisories/new)
(GitHub Private Vulnerability Reporting).

Inclua: versão do Outpost, versão do Windows, passos para reproduzir e o impacto que você
consegue demonstrar. Resposta esperada em até 7 dias; correção sai como release de patch.

## Versões suportadas

Apenas a última release recebe correção. O app se atualiza sozinho pelas Releases, então
"última" é o normal para quem instalou pelo instalador.

## Como o Outpost trata credenciais

Contexto útil para avaliar um achado:

- **Senhas e chaves nunca ficam em `connections.json`.** Ele guarda só uma `credentialRef`.
- **Cofre** (`vault.json`): cada segredo é cifrado com `safeStorage` do Electron (DPAPI no
  Windows — atrelado à conta do usuário do SO). Com **senha-mestra** ativa, há uma camada
  AES-256-GCM (chave derivada por scrypt) *antes* do DPAPI.
- **Renderer não lê segredo.** O processo principal expõe pelo IPC apenas status do cofre,
  `unlock` e `setMaster`; nenhum canal devolve senha em texto.
- **RDP** não escreve senha no arquivo `.rdp`: a credencial é gravada no Gerenciador de
  Credenciais do Windows (`TERMSRV/<host>`) via `CredWriteW` (FFI, sem passar a senha por argv),
  com persistência de sessão, e removida quando o `mstsc` fecha. Se o FFI não carregar, o
  fallback é o `cmdkey`, que expõe a senha no argv por um instante.
- **Abrir no Explorer / SMB** grava uma credencial `<host>` (tipo domínio) com persistência de
  sessão — some no logoff do Windows.
- **Host keys SSH**: toda conexão (terminal, SFTP, túneis e bastiões) passa por verificação.
  Primeiro contato pede confirmação da impressão digital (SHA256); chave diferente da salva para
  o mesmo tipo é tratada como possível MITM, bloqueada por padrão e só aceita com confirmação
  dupla. O `~/.ssh/known_hosts` do usuário é lido (somente leitura) e as chaves aceitas ficam em
  `%APPDATA%/Outpost/known_hosts.json`. Achados aqui são bem-vindos.
- **Túneis** escutam apenas em `127.0.0.1`.
- **Backup exportado** (`.outpost`) contém os segredos em claro *dentro* de um blob AES-256-GCM
  com chave derivada por scrypt da senha do backup (mínimo 8 caracteres). Quem tiver o arquivo
  e a senha tem as credenciais.
- **ProxyCommand** executa o comando configurado pelo próprio usuário via shell — trate
  conexões importadas de terceiros com o mesmo cuidado que um `~/.ssh/config` alheio.

## Fora de escopo

- Ataques que exigem acesso administrativo local prévio à máquina (DPAPI protege contra outro
  usuário do SO, não contra código rodando como você).
- Falhas do `mstsc`, do OpenSSH ou do próprio Windows.
- Ausência de assinatura de código no instalador — conhecido, rastreado em `docs/backlog.md`.
