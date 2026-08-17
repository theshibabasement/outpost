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
- **RDP** não escreve senha no arquivo `.rdp`: a credencial é injetada no cofre do Windows via
  `cmdkey` e o `.rdp` temporário é descartado depois.
- **Host keys SSH**: verificação e política de aceite são pontos sensíveis — achados aqui são
  bem-vindos.

## Fora de escopo

- Ataques que exigem acesso administrativo local prévio à máquina (DPAPI protege contra outro
  usuário do SO, não contra código rodando como você).
- Falhas do `mstsc`, do OpenSSH ou do próprio Windows.
- Ausência de assinatura de código no instalador — conhecido, rastreado em `docs/backlog.md`.
