// SOCKS5 mínimo (RFC 1928), só o necessário para o túnel dinâmico (-D): sem
// autenticação, comando CONNECT, endereços IPv4, IPv6 e nome de domínio.

export type SocksParse<T> =
  | { ok: true; value: T; consumed: number }
  | { ok: false; incomplete: true }
  | { ok: false; incomplete: false; error: string };

/** Saudação: VER(5) NMETHODS METHODS... — aceitamos se oferecer "sem auth" (0). */
export function parseGreeting(buf: Buffer): SocksParse<{ noAuth: boolean }> {
  if (buf.length < 2) return { ok: false, incomplete: true };
  if (buf[0] !== 5) return { ok: false, incomplete: false, error: "versão" };
  const n = buf[1];
  if (buf.length < 2 + n) return { ok: false, incomplete: true };
  const methods = buf.subarray(2, 2 + n);
  return { ok: true, value: { noAuth: methods.includes(0) }, consumed: 2 + n };
}

/** Pedido: VER CMD RSV ATYP DST.ADDR DST.PORT. */
export function parseRequest(
  buf: Buffer,
): SocksParse<{ cmd: number; host: string; port: number }> {
  if (buf.length < 5) return { ok: false, incomplete: true };
  if (buf[0] !== 5) return { ok: false, incomplete: false, error: "versão" };
  const cmd = buf[1];
  const atyp = buf[3];
  let host: string;
  let off: number;
  if (atyp === 1) {
    if (buf.length < 10) return { ok: false, incomplete: true };
    host = [...buf.subarray(4, 8)].join(".");
    off = 8;
  } else if (atyp === 3) {
    const len = buf[4];
    if (buf.length < 5 + len + 2) return { ok: false, incomplete: true };
    host = buf.subarray(5, 5 + len).toString("utf8");
    off = 5 + len;
  } else if (atyp === 4) {
    if (buf.length < 22) return { ok: false, incomplete: true };
    const parts: string[] = [];
    for (let i = 0; i < 16; i += 2) parts.push(buf.readUInt16BE(4 + i).toString(16));
    host = parts.join(":");
    off = 20;
  } else {
    return { ok: false, incomplete: false, error: "tipo de endereço" };
  }
  const port = buf.readUInt16BE(off);
  return { ok: true, value: { cmd, host, port }, consumed: off + 2 };
}

/** Resposta: REP 0 = sucesso, 1 = falha geral, 7 = comando não suportado. */
export function reply(rep: number): Buffer {
  return Buffer.from([5, rep, 0, 1, 0, 0, 0, 0, 0, 0]);
}
