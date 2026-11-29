import { describe, expect, it } from "vitest";
import {
  parseMRemoteNg,
  parsePuttyReg,
  parseSshConfig,
  parseWinScpReg,
  toConnectionInput,
} from "../src/main/services/importers";

describe("parseSshConfig", () => {
  it("lê hosts, ignora curingas e transforma ProxyJump", () => {
    const cfg = `
Host *
  User ignorado
Host bastion
  HostName 203.0.113.10
  User ops
  IdentityFile ~/.ssh/id_ed25519
Host app app-alias  # dois nomes
  HostName 10.0.0.5
  Port 2222
  User=deploy
  ProxyJump bastion
Host multi
  HostName 10.0.0.9
  ProxyJump a@b:22,c
Host *.internal
  User x
`;
    const items = parseSshConfig(cfg);
    expect(items.map((i) => i.name)).toEqual(["bastion", "app", "app-alias", "multi"]);
    expect(items[0]).toMatchObject({ host: "203.0.113.10", port: 22, username: "ops", keyPath: "~/.ssh/id_ed25519" });
    expect(items[1]).toMatchObject({ host: "10.0.0.5", port: 2222, username: "deploy", jumpName: "bastion" });
    expect(items[3].proxyCommand).toBe("ssh -W %h:%p -J a@b:22,c");
    expect(toConnectionInput(items[0]).ssh?.authMethod).toBe("key");
  });
});

describe("parsePuttyReg", () => {
  it("lê sessões SSH e decodifica nomes", () => {
    const out = `
HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Default%20Settings
    HostName    REG_SZ    

HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Meu%20Servidor
    HostName    REG_SZ    root@srv.example.com
    PortNumber    REG_DWORD    0x8ae
    Protocol    REG_SZ    ssh

HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\serial
    HostName    REG_SZ    COM1
    Protocol    REG_SZ    serial
`;
    const items = parsePuttyReg(out);
    expect(items).toEqual([
      { name: "Meu Servidor", protocol: "ssh", host: "srv.example.com", port: 2222, username: "root", keyPath: undefined },
    ]);
  });
});

describe("parseWinScpReg", () => {
  it("lê sessões SFTP com pastas", () => {
    const out = `
HKEY_CURRENT_USER\\Software\\Martin Prikryl\\WinSCP 2\\Sessions\\Clientes/Acme%20Prod
    HostName    REG_SZ    files.acme.com
    UserName    REG_SZ    acme
    PortNumber    REG_DWORD    0x16

HKEY_CURRENT_USER\\Software\\Martin Prikryl\\WinSCP 2\\Sessions\\ftp
    HostName    REG_SZ    ftp.x
    FSProtocol    REG_DWORD    0x5
`;
    expect(parseWinScpReg(out)).toEqual([
      { name: "Acme Prod", group: "Clientes", protocol: "ssh", host: "files.acme.com", port: 22, username: "acme", keyPath: undefined },
    ]);
  });
});

describe("parseMRemoteNg", () => {
  it("lê RDP e SSH com a pasta como grupo", () => {
    const xml = `<?xml version="1.0"?>
<Connections Name="Connections" FullFileEncryption="false">
  <Node Name="Produção" Type="Container">
    <Node Name="DC01" Type="Connection" Protocol="RDP" Hostname="dc01.corp" Port="3389" Username="adm" Domain="CORP" />
    <Node Name="Web &amp; API" Type="Connection" Protocol="SSH2" Hostname="10.0.0.7" Port="22" Username="ubuntu"></Node>
  </Node>
  <Node Name="VNC" Type="Connection" Protocol="VNC" Hostname="x" Port="5900" />
</Connections>`;
    expect(parseMRemoteNg(xml)).toEqual([
      { name: "DC01", protocol: "rdp", host: "dc01.corp", port: 3389, username: "adm", domain: "CORP", group: "Produção" },
      { name: "Web & API", protocol: "ssh", host: "10.0.0.7", port: 22, username: "ubuntu", domain: undefined, group: "Produção" },
    ]);
  });

  it("recusa arquivo totalmente cifrado com mensagem clara", () => {
    expect(() => parseMRemoteNg('<Connections FullFileEncryption="true">')).toThrow(/cifrado/);
  });
});
