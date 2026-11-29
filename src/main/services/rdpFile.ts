import {
  DEFAULT_RDP_OPTIONS,
  type Connection,
  type RdpOptions,
  type RdpResolution,
} from "@shared/types";

/**
 * Gera o conteúdo de um arquivo .rdp a partir de uma conexão. Função pura (sem I/O),
 * facilmente testável. A credencial NÃO vai aqui — é pré-injetada via `cmdkey` pelo
 * RdpLauncher, e o arquivo marca `prompt for credentials on client:i:0`.
 */
export function buildRdpFile(c: Connection): string {
  const rdp = c.rdp ?? DEFAULT_RDP_OPTIONS;
  const lines: string[] = [];

  const address = c.port && c.port !== 3389 ? `${c.host}:${c.port}` : c.host;
  lines.push(`full address:s:${address}`);

  if (c.username) {
    const user = c.domain ? `${c.domain}\\${c.username}` : c.username;
    lines.push(`username:s:${user}`);
  }
  if (c.domain) lines.push(`domain:s:${c.domain}`);

  // Resolução
  if (rdp.resolution === "fullscreen") {
    lines.push("screen mode id:i:2");
    lines.push("smart sizing:i:0");
  } else if (rdp.resolution === "fit") {
    lines.push("screen mode id:i:1");
    lines.push("smart sizing:i:1");
    lines.push("dynamic resolution:i:1");
  } else {
    lines.push("screen mode id:i:1");
    lines.push(`desktopwidth:i:${rdp.resolution.w}`);
    lines.push(`desktopheight:i:${rdp.resolution.h}`);
    lines.push("smart sizing:i:0");
  }

  lines.push(`use multimon:i:${rdp.multiMonitor ? 1 : 0}`);
  lines.push(`redirectclipboard:i:${rdp.redirectClipboard ? 1 : 0}`);
  lines.push(`drivestoredirect:s:${drivesValue(rdp)}`);

  // Qualidade / experiência
  if (rdp.quality === "auto") {
    lines.push("networkautodetect:i:1");
    lines.push("connection type:i:7");
  } else {
    lines.push("networkautodetect:i:0");
    lines.push(
      `connection type:i:${rdp.quality === "low" ? 1 : rdp.quality === "medium" ? 4 : 7}`,
    );
  }
  const lowFx = rdp.quality === "low";
  lines.push(`disable wallpaper:i:${lowFx ? 1 : 0}`);
  lines.push(`allow font smoothing:i:${lowFx ? 0 : 1}`);
  lines.push(`disable full window drag:i:${lowFx ? 1 : 0}`);
  lines.push(`disable menu anims:i:${lowFx ? 1 : 0}`);
  lines.push(`disable themes:i:${lowFx ? 1 : 0}`);

  // Segurança / comportamento
  lines.push("prompt for credentials on client:i:0");
  lines.push("authentication level:i:2");
  lines.push("redirectprinters:i:0");
  lines.push("audiomode:i:0");
  lines.push("bitmapcachepersistenable:i:1");
  if (rdp.admin) lines.push("administrative session:i:1");

  return lines.join("\r\n") + "\r\n";
}

/** `*` = todos; lista = só esses (formato do mstsc: `C:\;D:\;`). */
export function drivesValue(rdp: RdpOptions): string {
  if (!rdp.redirectDrives) return "";
  const drives = (rdp.drives ?? [])
    .map((d) => d.trim().toUpperCase().replace(/[:\\/]+$/, ""))
    .filter((d) => /^[A-Z]$/.test(d));
  if (!drives.length) return "*";
  return drives.map((d) => `${d}:\\;`).join("");
}

/** `\\host\share` normalizado (aceita "C$", "\\C$", "dados\sub"). */
export function uncPath(host: string, share?: string): string {
  const s = (share?.trim() || "C$").replace(/^[\\/]+/, "").replace(/\//g, "\\");
  return `\\\\${host}\\${s}`;
}

export interface ParsedRdp {
  name?: string;
  host: string;
  port: number;
  username?: string;
  domain?: string;
  rdp: RdpOptions;
}

function toMap(content: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const i1 = line.indexOf(":");
    if (i1 < 0) continue;
    const i2 = line.indexOf(":", i1 + 1);
    if (i2 < 0) continue;
    const key = line.slice(0, i1).trim().toLowerCase();
    map.set(key, line.slice(i2 + 1));
  }
  return map;
}

/** Parseia o conteúdo de um arquivo .rdp em campos de conexão. `null` se inválido. */
export function parseRdpFile(
  content: string,
  fallbackName?: string,
): ParsedRdp | null {
  const m = toMap(content);
  const address = m.get("full address")?.trim();
  if (!address) return null;

  let host = address;
  let port = 3389;
  const idx = address.lastIndexOf(":");
  if (idx > 0) {
    const maybePort = Number(address.slice(idx + 1));
    if (Number.isFinite(maybePort) && maybePort > 0) {
      host = address.slice(0, idx);
      port = maybePort;
    }
  }

  let username = m.get("username")?.trim() || undefined;
  let domain = m.get("domain")?.trim() || undefined;
  if (username && username.includes("\\")) {
    const [d, u] = username.split("\\");
    domain = domain || d;
    username = u;
  }

  const screenMode = Number(m.get("screen mode id") ?? "1");
  const smart = m.get("smart sizing") === "1";
  const w = Number(m.get("desktopwidth") ?? "0");
  const h = Number(m.get("desktopheight") ?? "0");
  let resolution: RdpResolution = "fit";
  if (screenMode === 2) resolution = "fullscreen";
  else if (w > 0 && h > 0 && !smart) resolution = { w, h };

  const driveSpec = (m.get("drivestoredirect") ?? "").trim();
  const listed = driveSpec
    .split(";")
    .map((d) => d.trim().match(/^([A-Za-z]):/)?.[1]?.toUpperCase())
    .filter((d): d is string => Boolean(d));
  const rdp: RdpOptions = {
    resolution,
    multiMonitor: m.get("use multimon") === "1",
    redirectDrives: driveSpec.includes("*") || listed.length > 0,
    drives: listed.length ? listed.map((d) => `${d}:`) : undefined,
    admin: m.get("administrative session") === "1" || undefined,
    redirectClipboard: (m.get("redirectclipboard") ?? "1") === "1",
    quality: "auto",
  };

  return { name: fallbackName, host, port, username, domain, rdp };
}
