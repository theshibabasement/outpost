import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Connection } from "@shared/types";
import { buildRdpFile, uncPath } from "./rdpFile";
import { tempDir } from "../util/paths";
import { deleteCredential, writeCredential } from "./winCred";

function qualifiedUser(c: Connection): string | undefined {
  if (!c.username) return undefined;
  return c.domain ? `${c.domain}\\${c.username}` : c.username;
}

/**
 * Lança o cliente RDP nativo (mstsc) com as opções da conexão. A credencial é
 * pré-injetada no Gerenciador de Credenciais (`TERMSRV/<host>`, ver winCred) logo
 * antes e removida quando a sessão fecha — nada de senha em texto no .rdp. O .rdp
 * temporário também é apagado ao término.
 */
export class RdpLauncher {
  async connect(
    c: Connection,
    secret?: string,
    onExit?: () => void,
  ): Promise<void> {
    const dir = tempDir();
    await fs.mkdir(dir, { recursive: true });
    const file = join(dir, `${c.id || randomUUID()}-${Date.now()}.rdp`);
    await fs.writeFile(file, buildRdpFile(c), "utf8");

    const target = `TERMSRV/${c.host}`;
    const user = qualifiedUser(c);
    let credAdded = false;
    if (secret && user) {
      await writeCredential(target, user, secret, "generic");
      credAdded = true;
    }

    const args = [file];
    if (c.rdp?.admin) args.push("/admin");
    const child = spawn("mstsc.exe", args, { detached: true, stdio: "ignore" });
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      void this.cleanup(file, credAdded ? target : null);
      onExit?.();
    };
    child.on("exit", finish);
    child.on("error", finish);
    child.unref();
  }

  /**
   * Autentica o SMB do host (credencial "domain" no Gerenciador de Credenciais,
   * que o Explorer e o Node usam ao abrir `\\host\share`) e devolve o caminho UNC.
   * A credencial vive até o logoff do Windows.
   */
  async authenticateShare(c: Connection, secret?: string): Promise<string> {
    const user = qualifiedUser(c);
    if (secret && user) await writeCredential(c.host, user, secret, "domain");
    return uncPath(c.host, c.rdp?.smbShare);
  }

  async openExplorer(c: Connection, secret?: string): Promise<string> {
    const unc = await this.authenticateShare(c, secret);
    const child = spawn("explorer.exe", [unc], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return unc;
  }

  private async cleanup(file: string, target: string | null): Promise<void> {
    try {
      await fs.rm(file, { force: true });
    } catch {
      // arquivo já removido — ignorar
    }
    if (target) await deleteCredential(target, "generic");
  }
}
