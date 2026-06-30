import type { ITheme } from "@xterm/xterm";

// Tema do terminal alinhado aos tokens do Outpost (escuro quente, acento âmbar #E8A23B).
export const xtermTheme: ITheme = {
  background: "#16140e",
  foreground: "#e7e3da",
  cursor: "#e8a23b",
  cursorAccent: "#16140e",
  selectionBackground: "rgba(232, 162, 59, 0.28)",

  black: "#2a2620",
  red: "#f87171",
  green: "#34d399",
  yellow: "#e8a23b",
  blue: "#7aa2f7",
  magenta: "#c792ea",
  cyan: "#56b6c2",
  white: "#d7d3c8",

  brightBlack: "#5b5750",
  brightRed: "#ff8a8a",
  brightGreen: "#5be6b0",
  brightYellow: "#f2b65a",
  brightBlue: "#9db8ff",
  brightMagenta: "#e0b0ff",
  brightCyan: "#7fd3de",
  brightWhite: "#f0ede4",
};
