## O que muda

<!-- Uma ou duas frases. Se fecha issue: "Fecha #123". -->

## Por quê

<!-- A decisão por trás da mudança. -->

## Como testei

<!-- O que você abriu no app, com qual host/protocolo, e o resultado. -->

## Checklist

- [ ] `npm run typecheck` passa
- [ ] `npm test` passa
- [ ] Lógica não trivial coberta por teste em `tests/`
- [ ] Canais IPC novos declarados em `src/shared/ipc-contract.ts` e usados pela fachada
- [ ] Nenhum segredo trafega para o renderer
- [ ] `CHANGELOG.md` atualizado (se muda comportamento visível)
