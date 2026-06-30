# Outpost — Marca & Design System

> Documento de referência para (1) **gerar a identidade visual / logo** e (2) **manter o
> design system** do app. Tema: console de operador, escuro quente, acento âmbar-sinal.
> Os tokens aqui refletem o código em `tailwind.config.ts` e `src/renderer/src/index.css`.

---

## 1. Essência da marca

- **Nome:** Outpost — "posto avançado". Você comanda máquinas remotas a partir de um ponto central.
- **Personalidade (3 palavras):** operador · preciso · confiável (calmo sob carga).
- **Sensação-alvo:** instrumento de trabalho sério, controle e competência. Não é brinquedo
  nem dashboard de marketing.
- **Metáfora visual:** farol / beacon de sinal numa fronteira — daí o acento âmbar.

---

## 2. Logo — instruções de geração

### 2.1 Conceito do símbolo
Um **beacon/sinal** que também lê como a inicial **"O"** de Outpost. Direções fortes:

1. **Anel-farol:** um anel (o "O") com um ponto/risco de sinal e 1–2 arcos de transmissão
   saindo dele (como ondas de rádio). Geométrico, fino, preciso.
2. **Torre de posto avançado:** silhueta minimalista de uma torre/antena com um ponto de luz
   no topo, dentro de um contêiner circular.
3. **Nó de rede:** um ponto central com 3 conexões/raios — alude a RDP+SSH+arquivos convergindo.

Recomendado: **opção 1 (anel-farol)** — combina o "O" do wordmark com a ideia de sinal, e
funciona bem em tamanhos pequenos (favicon, tray icon).

### 2.2 Regras
- **Geométrico e fino**, traço consistente (stroke ~2px num grid de 24). Cantos levemente
  arredondados (não totalmente afiados, não "bolha").
- **Monocromático primeiro:** desenhe em 1 cor. A versão colorida usa só o âmbar do acento.
- **Sem gradiente, sem sombra, sem 3D, sem bisel.** Nada de "glow" neon.
- Deve permanecer legível em **16px** (tray/favicon) e em **512px** (instalador/loja).
- Área de respiro: margem mínima = 1× a altura do traço ao redor do símbolo.

### 2.3 Prompts para ferramentas de IA (imagem/vetor)
Use como ponto de partida e itere. Peça **SVG** quando a ferramenta suportar.

**Prompt A — anel-farol (recomendado):**
> "Minimalist geometric logomark: a thin-stroke circle forming the letter O, with a small
> solid dot at the center and two concentric broadcast arcs radiating from the upper-right,
> like a signal beacon. Single amber color (oklch 0.80 0.135 75 / hex ~#E8A23B) on a dark
> warm-charcoal background (#1A1712). Flat, no gradient, no shadow, no 3D. Clean 24px grid,
> 2px consistent stroke, rounded line caps. Vector, scalable, works at 16px. Operator/console
> software brand named 'Outpost'."

**Prompt B — torre/antena:**
> "Minimalist line-art mark of a small outpost watchtower with a beacon light dot on top,
> enclosed in a circle. Monochrome amber on dark. Geometric, 2px stroke, flat, no gradient,
> reads clearly at small sizes. Brand: 'Outpost', remote-access tool."

**Prompt C — nó de rede:**
> "Geometric logomark: a central node with three thin radiating connection lines ending in
> small dots, suggesting converging remote sessions. Single amber color on warm-dark
> background. Flat, minimal, 2px stroke, scalable vector, legible at 16px. Brand 'Outpost'."

### 2.4 Wordmark
- Texto **"Outpost"** em **Bricolage Grotesque** (display), peso 600, tracking levemente
  negativo (~-0.01em). Caixa: "Outpost" (O maiúsculo, resto minúsculo).
- Lockup horizontal: símbolo + wordmark com gap = 0.6× a altura do símbolo.
- O símbolo deve poder substituir a letra "O" inicial do wordmark numa versão compacta.

### 2.5 Entregáveis / arquivos
Gerar e salvar em `assets/brand/`:
- `logomark.svg` (símbolo só), `logo-horizontal.svg` (lockup), `wordmark.svg`.
- Variações: `-amber` (cor), `-light` (sobre fundo claro), `-mono` (1 cor).
- **App icon** (Electron/NSIS): `build/icon.ico` (256×256 multi-res) e `build/icon.png` 512×512.
  Ícone deve ter ~12% de padding interno (o símbolo não encosta nas bordas).
- Favicon/tray: 16, 24, 32, 48 px (testar o símbolo nesses tamanhos antes de fechar).

### 2.6 SVG inicial (ponto de partida — anel-farol)
Pode colar num arquivo `.svg` e refinar:

```svg
<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="16" stroke="#E8A23B" stroke-width="4"/>
  <circle cx="32" cy="32" r="4" fill="#E8A23B"/>
  <path d="M46 18 A20 20 0 0 1 51 28" stroke="#E8A23B" stroke-width="4" stroke-linecap="round"/>
  <path d="M50 12 A28 28 0 0 1 57 27" stroke="#E8A23B" stroke-width="3" stroke-linecap="round" opacity="0.6"/>
</svg>
```

---

## 3. Design System

### 3.1 Cor (OKLCH)
Tema **escuro quente**: neutros tingidos para o hue âmbar (~75) com chroma baixíssimo, criando
coesão entre marca e superfícies. Acento raro (regra de peso **60-30-10**).

| Token | OKLCH | Uso |
|---|---|---|
| `bg` | `0.18 0.008 75` | fundo da aplicação |
| `panel` | `0.21 0.009 75` | painéis, listas |
| `panel2` | `0.24 0.010 75` | item de lista em hover, superfícies 2º nível |
| `elevated` | `0.28 0.012 75` | hover de controles, chips, toasts |
| `border` | `0.32 0.012 75` | bordas padrão (sempre completas, nunca faixa lateral) |
| `borderStrong` | `0.40 0.014 75` | borda em hover/ênfase |
| `fg` | `0.94 0.006 75` | texto principal (off-white quente) |
| `muted` | `0.72 0.010 75` | texto secundário |
| `faint` | `0.55 0.012 75` | texto terciário, metadados |
| `accent` | `0.80 0.135 75` | ação primária, estado ativo, foco, RDP |
| `accent.strong` | `0.74 0.15 70` | hover do acento |
| `accent.soft` | `0.30 0.05 75` | fundo de item ativo/chip |
| `accent.fg` | `0.20 0.02 75` | texto sobre o acento (escuro) |
| `ok` / `ssh` | `0.80 0.13 150` | sucesso; cor do protocolo SSH |
| `danger` | `0.68 0.18 25` | ação destrutiva, erro |

**Regras de cor:** OKLCH sempre; reduzir chroma perto de branco/preto; nunca preto/branco
puro; cinza sobre cor é proibido (usar tom do próprio fundo); proibido cyan-on-dark,
gradiente azul→roxo, neon e texto com gradiente.

### 3.2 Tipografia
| Papel | Família | Uso |
|---|---|---|
| Display | **Bricolage Grotesque Variable** | títulos, wordmark, headings de drawer/empty-state |
| UI / corpo | **Archivo Variable** | todo o texto de interface |
| Mono | **JetBrains Mono Variable** | IP, porta, host, usuário, terminal |

- Self-hosted via `@fontsource-variable/*` (offline, CSP-safe). Nunca CDN.
- Escala fixa em px/rem (app UI), hierarquia por peso/tamanho com contraste ≥ 1.25.
- Mono **marca dado de máquina** — não é decoração "techie".
- Tamanhos correntes: títulos 15–16px/600, corpo 13–13.5px, metadados 11–12px, labels 12px.

### 3.3 Espaçamento, raios, sombras
- Escala 4pt (Tailwind padrão): 4, 8, 12, 16, 24, 32, 48, 64.
- Use `gap` para espaçar irmãos (não margens). Varie o espaçamento para hierarquia.
- Raios: `lg` 8px (controles), `xl` 14px (botões, cards, badges).
- Sombras: `panel` (sutil, superfícies elevadas), `drawer` (lateral, profunda). Nada de
  sombra genérica em todo retângulo.

### 3.4 Componentes (já implementados em `src/renderer/src/design/`)
- **Button** (`Button.tsx`) — variantes `primary` (âmbar), `secondary` (borda+panel2),
  `ghost`, `danger` (borda âmbar-vermelha, fundo só em hover); tamanhos `sm`/`md`.
  `active:scale-[0.98]`, foco com ring âmbar. **Hierarquia importa** — nem todo botão é primário.
- **IconButton** — botão quadrado 32px só com ícone; sempre com `aria-label`.
- **fields** (`fields.tsx`) — `Field` (label+hint), `TextField` (com modo `mono`), `Select`
  (chevron via SVG inline), `Switch` (trilho 44×24, knob 16px em fluxo `inline-flex` —
  **nunca** posicionar o knob com `absolute` sem `left`), `SwitchRow` (label+hint+switch).
- **Drawer** (`Drawer.tsx`) — painel lateral direito para criar/editar. **Preferir a modal.**
  Esc fecha, backdrop escurece, entra com `translate-x` (ease-out, 300ms).
- **Confirm** (`Confirm.tsx`) — diálogo pequeno e centrado só para ações destrutivas.
- **Toaster/toast** (`Toaster.tsx`, `toast.ts`) — feedback transitório (info/ok/error),
  canto inferior direito, auto-dismiss ~4.2s.
- **EmptyState** (`EmptyState.tsx`) — estados vazios que ensinam (ícone, título display,
  descrição, ação opcional).
- **Padrões de feature:** badge de protocolo (monograma mono `RDP`/`SSH` tingido), linha de
  conexão com ações reveladas em hover, rail de grupos com contagem.

### 3.5 Ícones
- **lucide-react**, traço 2px, 14–18px. Sem ícone grande arredondado acima de cada título.

### 3.6 Movimento
- Easing `cubic-bezier(0.22, 1, 0.36, 1)` (ease-out-quint). Durações 180–340ms.
- Anime apenas `transform`/`opacity`. **Nunca** width/height/padding/margin. Sem bounce.
- Respeitar `prefers-reduced-motion` (classe `.rise` já desativa).
- Foco em poucos momentos: entrada de listas/toasts/drawer, feedback de estado.

### 3.7 Acessibilidade
- Contraste AA no texto; foco visível (ring âmbar) em todo elemento interativo.
- `role`/`aria-*` em switches (`role="switch"`/`aria-checked`), drawer (`dialog`),
  confirm (`alertdialog`), botões de ícone (`aria-label`).
- Alvos de toque ≥ 32px. Navegação por teclado (Esc fecha overlays; Enter confirma).

---

## 4. Teste anti-"AI slop"
Se alguém olhar e disser "uma IA fez isto", está errado. Proibições (são os "fingerprints"):
faixa colorida `border-left`/`right` > 1px; texto com gradiente; glassmorphism decorativo;
cyan-on-dark e gradientes azul→roxo; grids de cards idênticos icon+título+texto; sparklines
decorativos; sombras genéricas em retângulos arredondados; modais quando há alternativa.
