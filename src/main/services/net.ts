import { createSocket } from "node:dgram";
import { connect } from "node:net";
import type { ProbeResult } from "@shared/types";

/** Tenta abrir TCP em host:porta. Só mede alcance — não fala o protocolo. */
export function probe(
  id: string,
  host: string,
  port: number,
  timeoutMs = 2500,
): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    const sock = connect({ host, port });
    const done = (reachable: boolean): void => {
      sock.destroy();
      resolve({
        id,
        reachable,
        latencyMs: reachable ? Date.now() - started : undefined,
      });
    };
    sock.setTimeout(timeoutMs, () => done(false));
    sock.once("connect", () => done(true));
    sock.once("error", () => done(false));
  });
}

/** Executa tarefas com no máximo `limit` em paralelo. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Normaliza o MAC; null se inválido. Aceita `:`, `-`, `.` ou sem separador. */
export function parseMac(mac: string): Buffer | null {
  const hex = mac.replace(/[^0-9a-fA-F]/g, "");
  if (hex.length !== 12) return null;
  return Buffer.from(hex, "hex");
}

/** Pacote mágico: 6×0xFF + 16 repetições do MAC. */
export function magicPacket(mac: Buffer): Buffer {
  const parts: Buffer[] = [Buffer.alloc(6, 0xff)];
  for (let i = 0; i < 16; i++) parts.push(mac);
  return Buffer.concat(parts);
}

/** Envia Wake-on-LAN por broadcast UDP (portas 9 e 7). */
export async function wakeOnLan(mac: string): Promise<void> {
  const m = parseMac(mac);
  if (!m) throw new Error("Endereço MAC inválido.");
  const pkt = magicPacket(m);
  const sock = createSocket("udp4");
  await new Promise<void>((resolve, reject) => {
    sock.once("error", reject);
    sock.bind(() => {
      sock.setBroadcast(true);
      let pending = 2;
      for (const port of [9, 7]) {
        sock.send(pkt, port, "255.255.255.255", (err) => {
          if (err) reject(err);
          else if (--pending === 0) resolve();
        });
      }
    });
  }).finally(() => sock.close());
}
