import { describe, expect, it } from "vitest";
import { parseGreeting, parseRequest, reply } from "../src/main/services/socks";

describe("SOCKS5", () => {
  it("saudação: aceita sem autenticação e espera bytes faltantes", () => {
    expect(parseGreeting(Buffer.from([5]))).toEqual({ ok: false, incomplete: true });
    const g = parseGreeting(Buffer.from([5, 2, 2, 0]));
    expect(g).toEqual({ ok: true, value: { noAuth: true }, consumed: 4 });
    expect(parseGreeting(Buffer.from([4, 1, 0])).ok).toBe(false);
  });

  it("pedido CONNECT por domínio, IPv4 e IPv6", () => {
    const dom = Buffer.concat([
      Buffer.from([5, 1, 0, 3, 11]),
      Buffer.from("example.com"),
      Buffer.from([0x01, 0xbb]),
    ]);
    expect(parseRequest(dom)).toEqual({
      ok: true,
      value: { cmd: 1, host: "example.com", port: 443 },
      consumed: dom.length,
    });
    const v4 = Buffer.from([5, 1, 0, 1, 10, 0, 0, 5, 0, 22]);
    expect(parseRequest(v4)).toMatchObject({ ok: true, value: { host: "10.0.0.5", port: 22 } });
    const v6 = Buffer.concat([Buffer.from([5, 1, 0, 4]), Buffer.alloc(15), Buffer.from([1, 0, 80])]);
    expect(parseRequest(v6)).toMatchObject({ ok: true, value: { host: "0:0:0:0:0:0:0:1", port: 80 } });
    expect(parseRequest(dom.subarray(0, 8))).toEqual({ ok: false, incomplete: true });
  });

  it("resposta tem 10 bytes com o código", () => {
    expect([...reply(0)].slice(0, 2)).toEqual([5, 0]);
    expect(reply(7)).toHaveLength(10);
  });
});
