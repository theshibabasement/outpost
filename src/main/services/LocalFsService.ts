import { promises as fs } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import type { DirListing, FileEntry, FileKind } from "@shared/types";

/**
 * Operações no sistema de arquivos local. Caminhos UNC (`\\host\share`) também funcionam
 * aqui — é assim que damos suporte a SMB de forma leve (o Windows resolve o compartilhamento).
 */
export class LocalFsService {
  home(): string {
    return homedir();
  }

  async drives(): Promise<string[]> {
    const found: string[] = [];
    // C..Z (pula A/B de disquetes legados).
    for (let code = 67; code <= 90; code++) {
      const root = `${String.fromCharCode(code)}:\\`;
      try {
        await fs.access(root);
        found.push(root);
      } catch {
        // unidade ausente
      }
    }
    return found;
  }

  async list(path: string): Promise<DirListing> {
    const dirents = await fs.readdir(path, { withFileTypes: true });
    const entries: FileEntry[] = [];
    for (const d of dirents) {
      const full = join(path, d.name);
      let kind: FileKind = d.isDirectory()
        ? "dir"
        : d.isSymbolicLink()
          ? "link"
          : "file";
      let size = 0;
      let modified: string | undefined;
      try {
        const st = await fs.stat(full);
        size = st.size;
        modified = st.mtime.toISOString();
        if (st.isDirectory()) kind = "dir";
      } catch {
        // sem permissão ou link quebrado — mantém o que já temos
      }
      entries.push({ name: d.name, path: full, kind, size, modified });
    }
    return { path, entries };
  }

  async mkdir(path: string): Promise<void> {
    await fs.mkdir(path, { recursive: false });
  }

  async rename(from: string, to: string): Promise<void> {
    await fs.rename(from, to);
  }

  async remove(path: string, isDir: boolean): Promise<void> {
    await fs.rm(path, { recursive: isDir, force: true });
  }
}
