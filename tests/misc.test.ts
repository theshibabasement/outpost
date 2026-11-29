import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decryptBackup, encryptBackup } from "../src/main/services/backup";
import { magicPacket, mapLimit, parseMac } from "../src/main/services/net";
import { parseWslList } from "../src/main/services/shells";
import { SessionLogger, stripAnsi } from "../src/main/services/SessionLogger";
import { parseTailscaleStatus, suggestedProtocol } from "../src/main/services/tailscale";
import { applyIdentity } from "../src/main/services/credentials";
import { expandProxyCommand } from "../src/main/services/proxyCommand";
import { shQuote, startupLines } from "../src/main/services/SshService";
import { uncPath } from "../src/main/services/rdpFile";
import type { Connection, Identity } from "../src/shared/types";

const base: Connection = {
  id: "c1",
  name: "box",
  protocol: "ssh",
  host: "srv",
  port: 2222,
  username: "local",
  tags: [],
  favorite: false,
  credentialRef: "own",
  ssh: { authMethod: "password" },
  createdAt: "",
  updatedAt: "",
};

describe("backup", () => {
  it("cifra e decifra; senha errada falha com mensagem", () => {
    const text = encryptBackup(
      { exportedAt: "x", appVersion: "0", data: { a: 1 }, secrets: { r: "s3nh4" } },
      "senha-forte",
    );
    expect(text).not.toContain("s3nh4");
    expect(decryptBackup(text, "senha-forte").secrets.r).toBe("s3nh4");
    expect(() => decryptBackup(text, "outra-senha")).toThrow(/incorreta/);
    expect(() => decryptBackup("{}", "x")).toThrow(/não é um backup/);
    expect(() => encryptBackup({ exportedAt: "", appVersion: "", data: 0, secrets: {} }, "curta")).toThrow();
  });
});

describe("net", () => {
  it("valida MAC e monta o pacote mágico", () => {
    expect(parseMac("aa-bb-cc-dd-ee-ff")).toEqual(Buffer.from("aabbccddeeff", "hex"));
    expect(parseMac("xx")).toBeNull();
    const pkt = magicPacket(parseMac("01:02:03:04:05:06")!);
    expect(pkt).toHaveLength(102);
    expect(pkt.subarray(0, 6)).toEqual(Buffer.alloc(6, 0xff));
    expect(pkt.subarray(96)).toEqual(Buffer.from([1, 2, 3, 4, 5, 6]));
  });

  it("mapLimit preserva a ordem", async () => {
    const r = await mapLimit([3, 1, 2], 2, async (n) => {
      await new Promise((res) => setTimeout(res, n));
      return n * 10;
    });
    expect(r).toEqual([30, 10, 20]);
  });
});

describe("shells", () => {
  it("lê a saída UTF-16 do wsl -l -q", () => {
    const raw = Buffer.from("\uFEFFUbuntu\r\ndocker-desktop\r\n\r\n", "utf16le");
    expect(parseWslList(raw)).toEqual(["Ubuntu", "docker-desktop"]);
    expect(parseWslList(Buffer.from("Debian\n"))).toEqual(["Debian"]);
  });
});

describe("log de sessão", () => {
  it("remove ANSI e grava em arquivo", async () => {
    expect(stripAnsi("\x1b[31mvermelho\x1b[0m\x1b]0;titulo\x07 ok")).toBe("vermelho ok");
    const dir = mkdtempSync(join(tmpdir(), "outpost-log-"));
    const logger = new SessionLogger(dir);
    const path = await logger.start("t1", "srv/prod");
    logger.write("t1", "\x1b[1mhello\x1b[0m\r\n");
    logger.write("outra", "ignorado");
    logger.stop("t1");
    await new Promise((r) => setTimeout(r, 50));
    expect(path).toContain("srv_prod");
    expect(readFileSync(path, "utf8")).toContain("hello\r\n");
  });
});

describe("tailscale", () => {
  it("parseia o status JSON do CLI", () => {
    const st = parseTailscaleStatus(
      JSON.stringify({
        BackendState: "Running",
        CurrentTailnet: { Name: "acme.github" },
        Self: { ID: "1", HostName: "eu", DNSName: "eu.tail.ts.net.", TailscaleIPs: ["100.1.1.1"], OS: "windows" },
        Peer: {
          a: { ID: "2", HostName: "zeta", DNSName: "zeta.tail.ts.net.", TailscaleIPs: ["100.2.2.2"], OS: "linux", Online: false },
          b: { ID: "3", HostName: "alpha", DNSName: "alpha.tail.ts.net.", TailscaleIPs: ["100.3.3.3"], OS: "windows", Online: true, sshHostKeys: ["k"] },
        },
      }),
    );
    expect(st.running).toBe(true);
    expect(st.tailnet).toBe("acme.github");
    expect(st.peers.map((p) => p.hostName)).toEqual(["alpha", "zeta"]);
    expect(st.peers[0]).toMatchObject({ dnsName: "alpha.tail.ts.net", sshEnabled: true });
    expect(suggestedProtocol(st.peers[0])).toBe("rdp");
    expect(suggestedProtocol(st.peers[1])).toBe("ssh");
  });
});

describe("identidades", () => {
  it("aplica usuário, domínio e credencial da identidade", () => {
    const id: Identity = { id: "i", name: "adm", username: "root", kind: "key", credentialRef: "idref", createdAt: "", updatedAt: "" };
    const out = applyIdentity(base, id);
    expect(out).toMatchObject({ username: "root", credentialRef: "idref", ssh: { authMethod: "key" } });
    expect(base.username).toBe("local");
    expect(applyIdentity(base, undefined)).toBe(base);
  });
});

describe("ProxyCommand e startup", () => {
  it("expande %h %p %r %%", () => {
    expect(expandProxyCommand("coder ssh --stdio %r@%h:%p 100%%", base)).toBe(
      "coder ssh --stdio local@srv:2222 100%",
    );
  });

  it("monta as linhas iniciais com aspas seguras", () => {
    expect(shQuote("it's")).toBe(`'it'\\''s'`);
    expect(startupLines({ cwd: "/srv/app", commands: ["git status", " "] })).toEqual([
      "cd '/srv/app'",
      "git status",
    ]);
    expect(startupLines(undefined)).toEqual([]);
  });
});

describe("uncPath", () => {
  it("normaliza o compartilhamento", () => {
    expect(uncPath("srv")).toBe("\\\\srv\\C$");
    expect(uncPath("srv", "\\dados/sub")).toBe("\\\\srv\\dados\\sub");
  });
});

describe("resolveStart (terminal local)", () => {
  it("WSL recebe a pasta via --cd; demais shells usam cwd", async () => {
    const { resolveStart } = await import("../src/main/services/LocalPtyService");
    const { homedir } = await import("node:os");
    expect(resolveStart({ shell: "wsl.exe", args: ["-d", "Ubuntu"], cwd: "~/api" })).toEqual({
      args: ["-d", "Ubuntu", "--cd", "~/api"],
      cwd: homedir(),
    });
    expect(resolveStart({ shell: "C:\\Windows\\System32\\wsl.exe", cwd: "/srv" }).args).toEqual(["--cd", "/srv"]);
    expect(resolveStart({ shell: "pwsh.exe", cwd: "~" }).cwd).toBe(homedir());
    expect(resolveStart({ shell: "pwsh.exe" })).toEqual({ args: [], cwd: homedir() });
  });
});
