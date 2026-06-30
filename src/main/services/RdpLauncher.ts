import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Connection } from "@shared/types";
import { buildRdpFile } from "./rdpFile";
import { tempDir } from "../util/paths";

/**
 * Lança o cliente RDP nativo (mstsc) com as opções da conexão. A credencial é
 * pré-injetada via `cmdkey /generic:TERMSRV/<host>` logo antes e removida quando a
 * sessão fecha — evitando senha em texto no .rdp. O arquivo .rdp temporário também é
 * apagado ao término.
 *
 * Observação de segurança: `cmdkey /pass` expõe a senha no argv do processo cmdkey por um
 * instante (visível a quem inspeciona processos). É a forma suportada de pré-autenticar o
 * mstsc; aceitável para ferramenta interna. Os argumentos são passados como array (sem
 * shell), então não há injeção de comando.
 */
export class RdpLauncher {
  async connect(c: Connection, secret?: string): Promise<void> {
    const dir = tempDir();
    await fs.mkdir(dir, { recursive: true });
    const file = join(dir, `${c.id || randomUUID()}.rdp`);
    await fs.writeFile(file, buildRdpFile(c), "utf8");

    const target = `TERMSRV/${c.host}`;
    let credAdded = false;
    if (secret && c.username) {
      const user = c.domain ? `${c.domain}\\${c.username}` : c.username;
      await this.runCmdkey([
        "/generic:" + target,
        "/user:" + user,
        "/pass:" + secret,
      ]);
      credAdded = true;
    }

    const child = spawn("mstsc.exe", [file], {
      detached: true,
      stdio: "ignore",
    });
    const finish = (): void =>
      void this.cleanup(file, credAdded ? target : null);
    child.on("exit", finish);
    child.on("error", finish);
    child.unref();
  }

  private runCmdkey(args: string[]): Promise<void> {
    return new Promise((resolve) => {
      const p = spawn("cmdkey", args, { stdio: "ignore" });
      p.on("exit", () => resolve());
      p.on("error", () => resolve());
    });
  }

  private async cleanup(file: string, target: string | null): Promise<void> {
    try {
      await fs.rm(file, { force: true });
    } catch {
      // arquivo já removido — ignorar
    }
    if (target) await this.runCmdkey(["/delete:" + target]);
  }
}
