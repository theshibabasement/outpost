/** Variáveis `{{nome}}` de um snippet, sem repetição, na ordem em que aparecem. */
export function snippetVars(command: string): string[] {
  const out: string[] = [];
  for (const m of command.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

export function fillSnippet(command: string, values: Record<string, string>): string {
  return command.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_m, k: string) => values[k] ?? "");
}
