// Helpers de caminho do lado do renderer. O painel local é Windows (backslash, drives/UNC);
// o remoto é sempre POSIX (SFTP).

export function localJoin(dir: string, name: string): string {
  return dir.endsWith("\\") ? `${dir}${name}` : `${dir}\\${name}`;
}

/** Pai do caminho local; `null` significa "voltar para a lista de drives". */
export function localUp(dir: string): string | null {
  const d = dir.replace(/\\+$/, "");
  if (/^[A-Za-z]:$/.test(d)) return null; // raiz de drive -> lista de drives
  const idx = d.lastIndexOf("\\");
  if (idx < 0) return null;
  const parent = d.slice(0, idx);
  if (/^[A-Za-z]:$/.test(parent)) return `${parent}\\`; // raiz do drive
  if (parent === "\\" || parent === "") return null;
  return parent;
}

export function remoteJoin(dir: string, name: string): string {
  return dir === "/" ? `/${name}` : `${dir.replace(/\/+$/, "")}/${name}`;
}

export function remoteUp(p: string): string {
  if (p === "/" || p === "") return "/";
  const idx = p.replace(/\/+$/, "").lastIndexOf("/");
  return idx <= 0 ? "/" : p.slice(0, idx);
}

export function baseName(path: string): string {
  return (
    path
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? path
  );
}

/** Data curta (dd/mm/aa) ou string vazia quando ausente. */
export function relativeOrEmpty(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`;
}
