import type { Config } from "tailwindcss";

// Cores em OKLCH com placeholder <alpha-value> para que os modificadores de opacidade
// do Tailwind (ex.: bg-accent/15) funcionem. Tema escuro quente (hue ~75, âmbar).
const c = (l: number, chroma: number, h: number) =>
  `oklch(${l} ${chroma} ${h} / <alpha-value>)`;

export default {
  content: ["./src/renderer/index.html", "./src/renderer/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: c(0.18, 0.008, 75),
        panel: c(0.21, 0.009, 75),
        panel2: c(0.24, 0.01, 75),
        elevated: c(0.28, 0.012, 75),
        border: c(0.32, 0.012, 75),
        borderStrong: c(0.4, 0.014, 75),
        fg: c(0.94, 0.006, 75),
        muted: c(0.72, 0.01, 75),
        faint: c(0.55, 0.012, 75),
        accent: {
          DEFAULT: c(0.8, 0.135, 75),
          strong: c(0.74, 0.15, 70),
          soft: c(0.3, 0.05, 75),
          fg: c(0.2, 0.02, 75),
        },
        ok: c(0.8, 0.13, 150),
        danger: c(0.68, 0.18, 25),
        ssh: c(0.8, 0.13, 150),
      },
      fontFamily: {
        sans: ["Archivo Variable", "Segoe UI", "system-ui", "sans-serif"],
        display: [
          "Bricolage Grotesque Variable",
          "Archivo Variable",
          "system-ui",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono Variable",
          "Cascadia Code",
          "Consolas",
          "monospace",
        ],
      },
      borderRadius: {
        xl: "14px",
      },
      boxShadow: {
        panel:
          "0 1px 0 0 oklch(1 0 0 / 0.03) inset, 0 12px 32px -16px oklch(0 0 0 / 0.7)",
        drawer: "-24px 0 64px -24px oklch(0 0 0 / 0.6)",
      },
    },
  },
  plugins: [],
} satisfies Config;
