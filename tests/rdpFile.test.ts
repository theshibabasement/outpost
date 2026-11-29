import { describe, expect, it } from "vitest";
import { buildRdpFile, parseRdpFile } from "../src/main/services/rdpFile";
import {
  DEFAULT_RDP_OPTIONS,
  type Connection,
  type RdpOptions,
} from "../src/shared/types";

function conn(
  over: Partial<Connection> = {},
  rdp: Partial<RdpOptions> = {},
): Connection {
  return {
    id: "c1",
    name: "SRV",
    protocol: "rdp",
    host: "10.0.0.5",
    port: 3389,
    tags: [],
    favorite: false,
    createdAt: "2026-06-30T00:00:00.000Z",
    updatedAt: "2026-06-30T00:00:00.000Z",
    rdp: { ...DEFAULT_RDP_OPTIONS, ...rdp },
    ...over,
  };
}

describe("buildRdpFile", () => {
  it("inclui endereço; porta só quando diferente de 3389", () => {
    expect(buildRdpFile(conn())).toContain("full address:s:10.0.0.5\r\n");
    expect(buildRdpFile(conn({ port: 3390 }))).toContain(
      "full address:s:10.0.0.5:3390",
    );
  });

  it("compõe usuário com domínio", () => {
    const out = buildRdpFile(conn({ username: "admin", domain: "CORP" }));
    expect(out).toContain("username:s:CORP\\admin");
    expect(out).toContain("domain:s:CORP");
  });

  it("mapeia resolução fullscreen / fit / customizada", () => {
    expect(buildRdpFile(conn({}, { resolution: "fullscreen" }))).toContain(
      "screen mode id:i:2",
    );
    expect(buildRdpFile(conn({}, { resolution: "fit" }))).toContain(
      "smart sizing:i:1",
    );
    const custom = buildRdpFile(conn({}, { resolution: { w: 1920, h: 1080 } }));
    expect(custom).toContain("desktopwidth:i:1920");
    expect(custom).toContain("desktopheight:i:1080");
  });

  it("reflete redirecionamentos e multimonitor", () => {
    const out = buildRdpFile(
      conn(
        {},
        { multiMonitor: true, redirectDrives: true, redirectClipboard: false },
      ),
    );
    expect(out).toContain("use multimon:i:1");
    expect(out).toContain("drivestoredirect:s:*");
    expect(out).toContain("redirectclipboard:i:0");
  });

  it("não pede credenciais no cliente (pré-injetadas via cmdkey)", () => {
    expect(buildRdpFile(conn())).toContain(
      "prompt for credentials on client:i:0",
    );
  });
});

describe("parseRdpFile", () => {
  it("extrai host, porta, usuário e domínio", () => {
    const parsed = parseRdpFile(
      "full address:s:srv.example.com:3390\r\nusername:s:CORP\\admin\r\n",
      "Importada",
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.host).toBe("srv.example.com");
    expect(parsed?.port).toBe(3390);
    expect(parsed?.username).toBe("admin");
    expect(parsed?.domain).toBe("CORP");
    expect(parsed?.name).toBe("Importada");
  });

  it("retorna null sem full address", () => {
    expect(parseRdpFile("username:s:x\r\n")).toBeNull();
  });

  it("faz round-trip das opções principais de build → parse", () => {
    const original = conn(
      { host: "192.168.1.10", port: 3391, username: "op", domain: "ACME" },
      {
        resolution: { w: 2560, h: 1440 },
        multiMonitor: true,
        redirectDrives: true,
        redirectClipboard: false,
      },
    );
    const parsed = parseRdpFile(buildRdpFile(original));
    expect(parsed?.host).toBe("192.168.1.10");
    expect(parsed?.port).toBe(3391);
    expect(parsed?.username).toBe("op");
    expect(parsed?.domain).toBe("ACME");
    expect(parsed?.rdp.resolution).toEqual({ w: 2560, h: 1440 });
    expect(parsed?.rdp.multiMonitor).toBe(true);
    expect(parsed?.rdp.redirectDrives).toBe(true);
    expect(parsed?.rdp.redirectClipboard).toBe(false);
  });
});

describe("drivesValue", () => {
  it("todos, lista ou nenhum", async () => {
    const { drivesValue } = await import("../src/main/services/rdpFile");
    const base = { resolution: "fit" as const, multiMonitor: false, redirectClipboard: true, quality: "auto" as const };
    expect(drivesValue({ ...base, redirectDrives: false, drives: ["C:"] })).toBe("");
    expect(drivesValue({ ...base, redirectDrives: true })).toBe("*");
    expect(drivesValue({ ...base, redirectDrives: true, drives: ["c:", "D:\\", "zz"] })).toBe(String.raw`C:\;D:\;`);
  });
});
