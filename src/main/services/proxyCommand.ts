import { spawn, type ChildProcess } from "node:child_process";
import { Duplex } from "node:stream";
import type { Connection } from "@shared/types";

/** Expande %h, %p, %r e %% como o ProxyCommand do OpenSSH. */
export function expandProxyCommand(template: string, c: Connection): string {
  return template.replace(/%([hpr%])/g, (_m, k: string) => {
    if (k === "h") return c.host;
    if (k === "p") return String(c.port);
    if (k === "r") return c.username ?? "";
    return "%";
  });
}

/**
 * Executa o comando e usa stdin/stdout dele como o "socket" do ssh2. O stderr vira
 * a mensagem de erro quando o processo morre antes do handshake.
 */
export function spawnProxy(command: string): {
  sock: Duplex;
  child: ChildProcess;
  stderr: () => string;
} {
  const child = spawn(command, {
    shell: true,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let err = "";
  child.stderr?.on("data", (d: Buffer) => {
    err = (err + d.toString("utf8")).slice(-2000);
  });
  const sock = Duplex.from({
    readable: child.stdout!,
    writable: child.stdin!,
  });
  return { sock, child, stderr: () => err.trim() };
}
