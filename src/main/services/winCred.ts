import { spawn } from "node:child_process";

/**
 * Escrita no Gerenciador de Credenciais do Windows.
 *
 * Preferência: CredWriteW via FFI (koffi) — a senha nunca aparece no argv de um
 * processo. Fallback: `cmdkey`, que expõe a senha no argv por um instante (visível
 * a quem lista processos). O fallback cobre koffi ausente/incompatível.
 *
 * - generic  (CRED_TYPE_GENERIC = 1): "TERMSRV/<host>", lido pelo mstsc.
 * - domain   (CRED_TYPE_DOMAIN_PASSWORD = 2): "<host>", lido pelo cliente SMB
 *   (Explorer, \\host\share).
 *
 * Persistência CRED_PERSIST_SESSION: a credencial some no logoff do Windows.
 */
export type CredKind = "generic" | "domain";

const CRED_TYPE: Record<CredKind, number> = { generic: 1, domain: 2 };
const CRED_PERSIST_SESSION = 1;

interface Native {
  write: (target: string, user: string, pass: string, kind: CredKind) => boolean;
  remove: (target: string, kind: CredKind) => boolean;
}

let native: Native | null | undefined;

function loadNative(): Native | null {
  if (native !== undefined) return native;
  native = null;
  if (process.platform !== "win32") return native;
  try {
    // require dinâmico: falha de carga do binário cai no fallback do cmdkey.
    const koffi = require("koffi") as typeof import("koffi");
    const FILETIME = koffi.struct("OUTPOST_FILETIME", {
      dwLowDateTime: "uint32",
      dwHighDateTime: "uint32",
    });
    const CREDENTIALW = koffi.struct("OUTPOST_CREDENTIALW", {
      Flags: "uint32",
      Type: "uint32",
      TargetName: "str16",
      Comment: "str16",
      LastWritten: FILETIME,
      CredentialBlobSize: "uint32",
      CredentialBlob: "void *",
      Persist: "uint32",
      AttributeCount: "uint32",
      Attributes: "void *",
      TargetAlias: "str16",
      UserName: "str16",
    });
    const advapi = koffi.load("advapi32.dll");
    const CredWriteW = advapi.func("__stdcall", "CredWriteW", "bool", [
      koffi.pointer(CREDENTIALW),
      "uint32",
    ]);
    const CredDeleteW = advapi.func("__stdcall", "CredDeleteW", "bool", [
      "str16",
      "uint32",
      "uint32",
    ]);
    native = {
      write: (target, user, pass, kind) => {
        const blob = Buffer.from(pass, "utf16le");
        return Boolean(
          CredWriteW(
            {
              Flags: 0,
              Type: CRED_TYPE[kind],
              TargetName: target,
              Comment: null,
              LastWritten: { dwLowDateTime: 0, dwHighDateTime: 0 },
              CredentialBlobSize: blob.length,
              CredentialBlob: blob,
              Persist: CRED_PERSIST_SESSION,
              AttributeCount: 0,
              Attributes: null,
              TargetAlias: null,
              UserName: user,
            },
            0,
          ),
        );
      },
      remove: (target, kind) =>
        Boolean(CredDeleteW(target, CRED_TYPE[kind], 0)),
    };
  } catch {
    native = null;
  }
  return native;
}

function runCmdkey(args: string[]): Promise<void> {
  return new Promise((resolve) => {
    const p = spawn("cmdkey", args, { stdio: "ignore", windowsHide: true });
    p.on("exit", () => resolve());
    p.on("error", () => resolve());
  });
}

export async function writeCredential(
  target: string,
  user: string,
  pass: string,
  kind: CredKind,
): Promise<void> {
  const n = loadNative();
  if (n) {
    try {
      if (n.write(target, user, pass, kind)) return;
    } catch {
      // cai no cmdkey
    }
  }
  const flag = kind === "generic" ? "/generic:" : "/add:";
  await runCmdkey([flag + target, "/user:" + user, "/pass:" + pass]);
}

export async function deleteCredential(
  target: string,
  kind: CredKind,
): Promise<void> {
  const n = loadNative();
  if (n) {
    try {
      if (n.remove(target, kind)) return;
    } catch {
      // cai no cmdkey
    }
  }
  await runCmdkey(["/delete:" + target]);
}
