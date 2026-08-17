# Documentação do Outpost

Índice da documentação do projeto. Para instalar ou compilar, comece no
[README raiz](../README.md).

## Para quem vai usar

- [README raiz](../README.md) — instalação, recursos, fluxo de release.
- [CHANGELOG](../CHANGELOG.md) — o que mudou em cada versão.
- [SECURITY](../SECURITY.md) — como reportar vulnerabilidade e como as credenciais são
  protegidas (DPAPI, senha-mestra, `cmdkey`).

## Para quem vai contribuir

- [CONTRIBUTING](../CONTRIBUTING.md) — ambiente, estilo, commits e mapa da arquitetura.
- [`design/outpost-design-system.md`](design/outpost-design-system.md) — marca, logo, cores,
  tipografia e componentes. Leitura obrigatória antes de mexer na UI.
- [`backlog.md`](backlog.md) — itens futuros, dívidas conhecidas e decisões já tomadas
  (inclusive o patch do node-pty e a falta de assinatura de código).

## Especificação e planejamento

- [`specs/`](specs/) — spec e design de cada feature: o que o app faz e por quê.
- [`plans/`](plans/) — plano de implementação por fases, usado durante o desenvolvimento.

## Convenções da documentação

- Português do Brasil, tom direto.
- Documento explica **decisão e porquê**; o passo-a-passo repetível vive no README.
- Feature nova relevante entra no `CHANGELOG.md` no mesmo PR.
