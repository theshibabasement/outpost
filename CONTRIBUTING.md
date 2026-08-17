# Contribuindo com o Outpost

Obrigado pelo interesse. Este guia cobre o mínimo para uma contribuição entrar rápido.

## Ambiente

Windows 10/11, Node 20+ e npm. O app é Windows-only (RDP via `mstsc`, cofre via DPAPI), então
o desenvolvimento também é.

```bash
npm install
npm run dev        # app em modo dev (HMR)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
```

Para trabalhar no terminal local (`node-pty`) ou gerar instalador, veja os pré-requisitos de
build no [README](README.md#pré-requisitos-do-npm-run-rebuild-apenas-na-máquina-de-build).

## Antes de abrir um PR

1. `npm run typecheck` e `npm test` passando.
2. Lógica não trivial acompanhada de teste (`tests/*.test.ts`, sem framework extra).
3. Um PR por assunto. Refatoração ampla junto de feature dificulta a review.
4. Descreva **como testou** — o que abriu no app, com qual host/protocolo.

## Estilo

- **TypeScript estrito.** Sem `any` novo; tipos compartilhados em `src/shared/types.ts`.
- **Comentários em português**, e só onde explicam o *porquê* (uma decisão, uma armadilha).
  Código óbvio não precisa de comentário.
- **IPC sempre pelo contrato**: canais em `src/shared/ipc-contract.ts`, fachada tipada em
  `src/renderer/src/lib/ipc.ts`. O renderer nunca usa string de canal crua.
- **Segredo nunca sai do main.** O renderer lê status do cofre, jamais a senha em si.
- UI segue o design system em `docs/design/outpost-design-system.md` (componentes em
  `src/renderer/src/design/`).

## Commits

Conventional Commits, assunto em português e no imperativo:

```
feat(terminal): menu de contexto com copiar e colar
fix(ssh): trata keyboard-interactive sem prompt
docs: descreve fluxo de release
```

Escopos usados: `conexoes`, `rdp`, `ssh`, `terminal`, `arquivos`, `config`, `ui`, `build`,
`docs`.

## Arquitetura em uma tela

```
src/main/       processo principal: serviços (SSH, PTY, SFTP, RDP, cofre) e handlers IPC
src/preload/    ponte contextIsolated — expõe só invoke/on
src/renderer/   React + Tailwind: features/, design/ (componentes), store/ (Zustand), lib/
src/shared/     contrato IPC e tipos usados pelos dois lados
tests/          Vitest sobre a lógica do main (sem Electron em runtime)
```

## Reportando bug ou pedindo feature

Use os templates em [Issues](https://github.com/theshibabasement/outpost/issues/new/choose).
Vulnerabilidade **não** vai em issue pública — siga o [SECURITY.md](SECURITY.md).
