import type { ConnectionInput, Protocol } from "@shared/types";
import { DEFAULT_PORT, DEFAULT_RDP_OPTIONS, DEFAULT_SSH_OPTIONS } from "@shared/types";

// Parsers puros dos formatos de outras ferramentas. Nenhum importa senha: PuTTY
// não guarda, WinSCP e mRemoteNG guardam ofuscado/cifrado com chave própria — o
// usuário informa a credencial no Outpost (ou vincula uma identidade).

export interface ImportedConnection {
  name: string;
  protocol: Protocol;
  host: string;
  port: number;
  username?: string;
  domain?: string;
  /** Caminho de chave privada citado pela origem (só informativo). */
  keyPath?: string;
  /** Nome de outro item importado usado como bastião. */
  jumpName?: string;
  proxyCommand?: string;
  group?: string;
}

export function toConnectionInput(i: ImportedConnection): ConnectionInput {
  return {
    name: i.name,
    protocol: i.protocol,
    host: i.host,
    port: i.port || DEFAULT_PORT[i.protocol],
    username: i.username,
    domain: i.domain,
    tags: [],
    favorite: false,
    rdp: i.protocol === "rdp" ? { ...DEFAULT_RDP_OPTIONS } : undefined,
    ssh:
      i.protocol === "ssh"
        ? {
            ...DEFAULT_SSH_OPTIONS,
            authMethod: i.keyPath ? "key" : "password",
            privateKeyPath: i.keyPath,
            proxyCommand: i.proxyCommand,
          }
        : undefined,
  };
}

// ---- ~/.ssh/config ----

/**
 * Lê blocos `Host` do OpenSSH. Padrões com curinga (`*`, `?`, `!`) são defaults,
 * não destinos, e ficam de fora; o bloco `Host *` não é aplicado (os valores dele
 * normalmente são opções do cliente, não do destino).
 */
export function parseSshConfig(content: string): ImportedConnection[] {
  const out: ImportedConnection[] = [];
  let current: { aliases: string[]; opts: Map<string, string> } | null = null;
  const flush = (): void => {
    if (!current) return;
    for (const alias of current.aliases) {
      if (/[*?!]/.test(alias)) continue;
      const o = current.opts;
      const jump = o.get("proxyjump");
      out.push({
        name: alias,
        protocol: "ssh",
        host: o.get("hostname") ?? alias,
        port: Number(o.get("port")) || 22,
        username: o.get("user"),
        keyPath: o.get("identityfile"),
        // ProxyJump com vários saltos ou user@host:porta fica como ProxyCommand.
        jumpName: jump && /^[\w.-]+$/.test(jump) ? jump : undefined,
        proxyCommand:
          o.get("proxycommand") ??
          (jump && !/^[\w.-]+$/.test(jump) ? `ssh -W %h:%p -J ${jump}` : undefined),
      });
    }
    current = null;
  };
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^(\S+)\s*(?:=\s*|\s+)(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim().replace(/^"(.*)"$/, "$1");
    if (key === "host") {
      flush();
      current = { aliases: value.split(/\s+/), opts: new Map() };
    } else if (key === "match") {
      flush();
    } else if (current && !current.opts.has(key)) {
      // Como no OpenSSH: o primeiro valor vence.
      current.opts.set(key, value);
    }
  }
  flush();
  return out;
}

// ---- PuTTY (saída de `reg query ...\PuTTY\Sessions /s`) ----

function decodePuttyName(s: string): string {
  return s.replace(/%([0-9A-Fa-f]{2})/g, (_m, h: string) =>
    String.fromCharCode(parseInt(h, 16)),
  );
}

/** Parseia `reg query HKCU\Software\SimonTatham\PuTTY\Sessions /s`. */
export function parsePuttyReg(content: string): ImportedConnection[] {
  const out: ImportedConnection[] = [];
  let name: string | null = null;
  let vals = new Map<string, string>();
  const flush = (): void => {
    if (name === null) return;
    const proto = (vals.get("Protocol") ?? "ssh").toLowerCase();
    const host = vals.get("HostName") ?? "";
    if (proto === "ssh" && host) {
      // HostName pode vir como user@host.
      const at = host.lastIndexOf("@");
      out.push({
        name,
        protocol: "ssh",
        host: at >= 0 ? host.slice(at + 1) : host,
        port: Number(vals.get("PortNumber")) || 22,
        username: vals.get("UserName") || (at >= 0 ? host.slice(0, at) : undefined),
        keyPath: vals.get("PublicKeyFile") || undefined,
      });
    }
    name = null;
    vals = new Map();
  };
  for (const raw of content.split(/\r?\n/)) {
    const key = raw.match(/\\Sessions\\(.+)$/);
    if (key) {
      flush();
      const n = decodePuttyName(key[1].trim());
      name = n === "Default Settings" ? null : n;
      continue;
    }
    const v = raw.match(/^\s+(\S+)\s+REG_(?:SZ|DWORD|EXPAND_SZ)\s*(.*)$/);
    if (v && name !== null) {
      const [, k, val] = v;
      vals.set(k, /^0x[0-9a-f]+$/i.test(val) ? String(parseInt(val, 16)) : val.trim());
    }
  }
  flush();
  return out;
}

// ---- WinSCP (saída de `reg query ...\WinSCP 2\Sessions /s`) ----

/** Parseia `reg query "HKCU\Software\Martin Prikryl\WinSCP 2\Sessions" /s`. */
export function parseWinScpReg(content: string): ImportedConnection[] {
  const out: ImportedConnection[] = [];
  let name: string | null = null;
  let vals = new Map<string, string>();
  const flush = (): void => {
    if (name === null) return;
    const host = vals.get("HostName");
    // FSProtocol: 0 SCP, 2 SFTP (padrão quando ausente), 5 FTP, 7 S3/WebDAV…
    const fsProto = Number(vals.get("FSProtocol") ?? "2");
    if (host && (fsProto === 0 || fsProto === 1 || fsProto === 2)) {
      const parts = name.split("/");
      out.push({
        name: parts[parts.length - 1],
        group: parts.length > 1 ? parts.slice(0, -1).join("/") : undefined,
        protocol: "ssh",
        host,
        port: Number(vals.get("PortNumber")) || 22,
        username: vals.get("UserName") || undefined,
        keyPath: vals.get("PublicKeyFile") || undefined,
      });
    }
    name = null;
    vals = new Map();
  };
  for (const raw of content.split(/\r?\n/)) {
    const key = raw.match(/\\Sessions\\(.+)$/);
    if (key) {
      flush();
      const n = decodeURIComponent(key[1].trim().replace(/%(?![0-9A-Fa-f]{2})/g, "%25"));
      name = n === "Default%20Settings" || n === "Default Settings" ? null : n;
      continue;
    }
    const v = raw.match(/^\s+(\S+)\s+REG_(?:SZ|DWORD|EXPAND_SZ)\s*(.*)$/);
    if (v && name !== null) {
      const [, k, val] = v;
      vals.set(k, /^0x[0-9a-f]+$/i.test(val) ? String(parseInt(val, 16)) : val.trim());
    }
  }
  flush();
  return out;
}

// ---- mRemoteNG (confCons.xml) ----

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  if (!m) return undefined;
  return m[1]
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Lê os nós `<Node Type="Connection">` do confCons.xml, mantendo a pasta
 * (`Type="Container"`) mais próxima como grupo. Arquivo com
 * `FullFileEncryption="true"` não é legível sem a senha do mRemoteNG.
 */
export function parseMRemoteNg(xml: string): ImportedConnection[] {
  if (/FullFileEncryption="true"/i.test(xml)) {
    throw new Error(
      "O confCons.xml está totalmente cifrado. Desative “Criptografia completa do arquivo” no mRemoteNG e exporte de novo.",
    );
  }
  const out: ImportedConnection[] = [];
  const stack: string[] = [];
  const re = /<Node\b[^>]*?(\/?)>|<\/Node>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const tag = m[0];
    if (tag === "</Node>") {
      stack.pop();
      continue;
    }
    const selfClosing = m[1] === "/";
    const type = attr(tag, "Type");
    const name = attr(tag, "Name") ?? "";
    if (type === "Container") {
      if (!selfClosing) stack.push(name);
      continue;
    }
    if (!selfClosing) stack.push(""); // conexões raramente têm filhos
    if (type !== "Connection") continue;
    const proto = (attr(tag, "Protocol") ?? "").toUpperCase();
    const protocol: Protocol | null =
      proto === "RDP" ? "rdp" : proto.startsWith("SSH") ? "ssh" : null;
    const host = attr(tag, "Hostname");
    if (!protocol || !host) continue;
    const group = stack.filter(Boolean).pop();
    out.push({
      name: name || host,
      protocol,
      host,
      port: Number(attr(tag, "Port")) || DEFAULT_PORT[protocol],
      username: attr(tag, "Username") || undefined,
      domain: protocol === "rdp" ? attr(tag, "Domain") || undefined : undefined,
      group,
    });
  }
  return out;
}
