import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { randomUUID } from "node:crypto";
import type { Client } from "ssh2";
import type { ActiveTunnel, Connection, TunnelSpec } from "@shared/types";
import type { SshConnector } from "./SshConnector";
import { parseGreeting, parseRequest, reply } from "./socks";

interface Running {
  info: ActiveTunnel;
  server: Server;
  sockets: Set<Socket>;
}

interface SharedClient {
  client: Promise<Client>;
  refs: number;
}

function pipeThrough(client: Client, sock: Socket, host: string, port: number, head?: Buffer): void {
  client.forwardOut(
    sock.remoteAddress ?? "127.0.0.1",
    sock.remotePort ?? 0,
    host,
    port,
    (err, ch) => {
      if (err) {
        sock.destroy();
        return;
      }
      if (head?.length) ch.write(head);
      sock.pipe(ch).pipe(sock);
      ch.on("close", () => sock.destroy());
      sock.on("close", () => ch.close());
    },
  );
}

/** Atende um cliente SOCKS5 e encaminha o CONNECT pelo SSH. */
function handleSocks(client: Client, sock: Socket): void {
  let buf = Buffer.alloc(0);
  let stage: "greet" | "request" = "greet";
  const onData = (d: Buffer): void => {
    buf = Buffer.concat([buf, d]);
    if (stage === "greet") {
      const g = parseGreeting(buf);
      if (!g.ok) {
        if (!g.incomplete) sock.destroy();
        return;
      }
      if (!g.value.noAuth) {
        sock.end(Buffer.from([5, 0xff]));
        return;
      }
      sock.write(Buffer.from([5, 0]));
      buf = buf.subarray(g.consumed);
      stage = "request";
    }
    const r = parseRequest(buf);
    if (!r.ok) {
      if (!r.incomplete) sock.end(reply(1));
      return;
    }
    sock.off("data", onData);
    if (r.value.cmd !== 1) {
      sock.end(reply(7));
      return;
    }
    const rest = buf.subarray(r.consumed);
    client.forwardOut("127.0.0.1", 0, r.value.host, r.value.port, (err, ch) => {
      if (err) {
        sock.end(reply(1));
        return;
      }
      sock.write(reply(0));
      if (rest.length) ch.write(rest);
      sock.pipe(ch).pipe(sock);
      ch.on("close", () => sock.destroy());
      sock.on("close", () => ch.close());
    });
  };
  sock.on("data", onData);
}

/**
 * Port forwards SSH: local (-L) e dinâmico/SOCKS5 (-D), escutando só em
 * 127.0.0.1. Túneis da mesma conexão compartilham um único cliente SSH (contagem
 * de referências); se ele cair, todos os túneis dela são encerrados.
 */
export class TunnelService {
  private running = new Map<string, Running>();
  private clients = new Map<string, SharedClient>();

  constructor(
    private readonly connector: SshConnector,
    private readonly onChange: (list: ActiveTunnel[]) => void,
  ) {}

  list(): ActiveTunnel[] {
    return [...this.running.values()].map((r) => r.info);
  }

  private acquire(conn: Connection): Promise<Client> {
    const shared = this.clients.get(conn.id);
    if (shared) {
      shared.refs++;
      return shared.client;
    }
    const client = this.connector.connect(conn).then((c) => {
      const drop = (): void => {
        if (this.clients.get(conn.id)?.client !== client) return;
        this.clients.delete(conn.id);
        for (const r of [...this.running.values()]) {
          if (r.info.connectionId === conn.id) this.closeRunning(r);
        }
        this.onChange(this.list());
      };
      c.on("close", drop);
      c.on("error", drop);
      return c;
    });
    this.clients.set(conn.id, { client, refs: 1 });
    client.catch(() => this.clients.delete(conn.id));
    return client;
  }

  private release(connectionId: string): void {
    const shared = this.clients.get(connectionId);
    if (!shared) return;
    shared.refs--;
    if (shared.refs > 0) return;
    this.clients.delete(connectionId);
    void shared.client.then((c) => c.end()).catch(() => undefined);
  }

  async start(conn: Connection, spec: TunnelSpec, forRdp = false): Promise<ActiveTunnel> {
    const id = `${conn.id}:${spec.id}`;
    const existing = this.running.get(id);
    if (existing) return existing.info;
    if (spec.kind === "local" && (!spec.remoteHost || !spec.remotePort)) {
      throw new Error("Túnel local precisa de host e porta de destino.");
    }

    const client = await this.acquire(conn);
    const sockets = new Set<Socket>();
    const server = createServer((sock) => {
      sockets.add(sock);
      sock.on("close", () => sockets.delete(sock));
      sock.on("error", () => sock.destroy());
      if (spec.kind === "dynamic") handleSocks(client, sock);
      else pipeThrough(client, sock, spec.remoteHost!, spec.remotePort!);
    });

    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(spec.localPort || 0, "127.0.0.1", () => resolve());
      });
    } catch (err) {
      this.release(conn.id);
      const code = (err as NodeJS.ErrnoException).code;
      throw new Error(
        code === "EADDRINUSE"
          ? `A porta local ${spec.localPort} já está em uso.`
          : (err as Error).message,
      );
    }

    const info: ActiveTunnel = {
      id,
      connectionId: conn.id,
      connectionName: conn.name,
      spec,
      localPort: (server.address() as AddressInfo).port,
      forRdp: forRdp || undefined,
    };
    this.running.set(id, { info, server, sockets });
    this.onChange(this.list());
    return info;
  }

  /** Túnel efêmero até host:porta — usado pelo RDP via SSH. */
  startEphemeral(conn: Connection, host: string, port: number): Promise<ActiveTunnel> {
    return this.start(
      conn,
      { id: `rdp-${randomUUID()}`, kind: "local", localPort: 0, remoteHost: host, remotePort: port },
      true,
    );
  }

  private closeRunning(r: Running): void {
    this.running.delete(r.info.id);
    for (const s of r.sockets) s.destroy();
    r.server.close();
  }

  stop(id: string): void {
    const r = this.running.get(id);
    if (!r) return;
    this.closeRunning(r);
    this.release(r.info.connectionId);
    this.onChange(this.list());
  }

  stopAll(): void {
    for (const id of [...this.running.keys()]) this.stop(id);
  }
}
