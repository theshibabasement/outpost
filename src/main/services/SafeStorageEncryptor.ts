import { safeStorage } from "electron";
import type { Encryptor } from "./CredentialVault";

/**
 * Encryptor de produção: usa o `safeStorage` do Electron, que no Windows é
 * respaldado por DPAPI (chave atrelada ao usuário do SO). Como `safeStorage`
 * opera sobre strings, segredos binários trafegam em base64.
 */
export class SafeStorageEncryptor implements Encryptor {
  get available(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  encrypt(plain: Buffer): Buffer {
    return safeStorage.encryptString(plain.toString("base64"));
  }

  decrypt(enc: Buffer): Buffer {
    return Buffer.from(safeStorage.decryptString(enc), "base64");
  }
}
