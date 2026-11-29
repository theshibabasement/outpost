import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DetectedShell } from "@shared/types";

/**
 * `wsl -l -q` escreve em UTF-16LE (com NULs) e às vezes com BOM. Função pura para
 * testar sem WSL.
 */
export function parseWslList(raw: Buffer): string[] {
  const looksUtf16 = raw.length > 1 && raw.includes(0);
  const text = looksUtf16 ? raw.toString("utf16le") : raw.toString("utf8");
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\0/g, "").trim())
    .filter(Boolean);
}

function listWslDistros(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      "wsl.exe",
      ["-l", "-q"],
      { encoding: "buffer", windowsHide: true, timeout: 4000 },
      (err, stdout) => resolve(err ? [] : parseWslList(stdout)),
    );
  });
}

function firstExisting(paths: string[]): string | undefined {
  return paths.find((p) => existsSync(p));
}

/** Shells disponíveis nesta máquina, na ordem em que aparecem no seletor. */
export async function detectShells(): Promise<DetectedShell[]> {
  if (process.platform !== "win32") {
    const sh = process.env["SHELL"] ?? "/bin/bash";
    return [{ name: "Shell padrão", shell: sh, args: ["-l"] }];
  }
  const env = process.env;
  const sysRoot = env["SystemRoot"] ?? "C:\\Windows";
  const pf = env["ProgramFiles"] ?? "C:\\Program Files";
  const pf86 = env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const local = env["LOCALAPPDATA"] ?? "";
  const out: DetectedShell[] = [];

  const pwsh = firstExisting([
    join(pf, "PowerShell", "7", "pwsh.exe"),
    join(pf, "PowerShell", "7-preview", "pwsh.exe"),
  ]);
  if (pwsh) out.push({ name: "PowerShell 7", shell: pwsh, args: ["-NoLogo"] });
  out.push({
    name: "Windows PowerShell",
    shell: "powershell.exe",
    args: ["-NoLogo"],
  });
  out.push({ name: "Prompt de Comando", shell: join(sysRoot, "System32", "cmd.exe") });

  const gitBash = firstExisting([
    join(pf, "Git", "bin", "bash.exe"),
    join(pf86, "Git", "bin", "bash.exe"),
    local && join(local, "Programs", "Git", "bin", "bash.exe"),
  ].filter(Boolean) as string[]);
  if (gitBash) {
    out.push({ name: "Git Bash", shell: gitBash, args: ["--login", "-i"] });
  }

  for (const d of await listWslDistros()) {
    out.push({ name: `WSL · ${d}`, shell: "wsl.exe", args: ["-d", d] });
  }
  return out;
}
