import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { TailscalePeer, TailscaleStatus } from "@shared/types";

// Integração pelo CLI local (`tailscale status --json`): usa o login que o
// usuário já tem no app do Tailscale, sem chave de API nem chamada à nuvem.

interface RawNode {
  ID?: string;
  PublicKey?: string;
  HostName?: string;
  DNSName?: string;
  TailscaleIPs?: string[];
  OS?: string;
  Online?: boolean;
  Tags?: string[];
  sshHostKeys?: string[];
}

interface RawStatus {
  BackendState?: string;
  Self?: RawNode;
  Peer?: Record<string, RawNode>;
  CurrentTailnet?: { Name?: string; MagicDNSSuffix?: string };
}

function toPeer(n: RawNode, self = false): TailscalePeer {
  return {
    id: n.ID ?? n.PublicKey ?? n.HostName ?? "",
    hostName: n.HostName ?? "",
    dnsName: (n.DNSName ?? "").replace(/\.$/, ""),
    ips: n.TailscaleIPs ?? [],
    os: (n.OS ?? "").toLowerCase(),
    online: self ? true : Boolean(n.Online),
    self: self || undefined,
    tags: n.Tags?.length ? n.Tags : undefined,
    sshEnabled: (n.sshHostKeys?.length ?? 0) > 0 || undefined,
  };
}

/** Converte a saída JSON do CLI. Função pura (testável sem Tailscale). */
export function parseTailscaleStatus(json: string): TailscaleStatus {
  const raw = JSON.parse(json) as RawStatus;
  const peers = Object.values(raw.Peer ?? {})
    .map((p) => toPeer(p))
    .sort(
      (a, b) =>
        Number(b.online) - Number(a.online) ||
        a.hostName.localeCompare(b.hostName),
    );
  return {
    installed: true,
    running: raw.BackendState === "Running",
    backendState: raw.BackendState,
    tailnet: raw.CurrentTailnet?.Name,
    self: raw.Self ? toPeer(raw.Self, true) : undefined,
    peers,
  };
}

/** Protocolo sugerido para importar um dispositivo do tailnet. */
export function suggestedProtocol(p: TailscalePeer): "rdp" | "ssh" {
  return p.os === "windows" ? "rdp" : "ssh";
}

function candidates(): string[] {
  if (process.platform !== "win32") return ["tailscale"];
  const pf = process.env["ProgramFiles"] ?? "C:\\Program Files";
  const installed = join(pf, "Tailscale", "tailscale.exe");
  return existsSync(installed) ? [installed, "tailscale.exe"] : ["tailscale.exe"];
}

function run(exe: string): Promise<{ out: string } | { err: NodeJS.ErrnoException; out: string }> {
  return new Promise((resolve) => {
    execFile(
      exe,
      ["status", "--json"],
      { windowsHide: true, timeout: 5000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) =>
        resolve(err ? { err: err as NodeJS.ErrnoException, out: stdout } : { out: stdout }),
    );
  });
}

export async function tailscaleStatus(): Promise<TailscaleStatus> {
  for (const exe of candidates()) {
    const r = await run(exe);
    if ("err" in r && r.err.code === "ENOENT") continue;
    // Com o serviço parado o CLI sai com erro mas ainda pode imprimir JSON.
    try {
      if (r.out.trim()) return parseTailscaleStatus(r.out);
    } catch {
      // saída não-JSON
    }
    return {
      installed: true,
      running: false,
      peers: [],
      error: "err" in r ? r.err.message.split("\n")[0] : undefined,
    };
  }
  return { installed: false, running: false, peers: [] };
}
