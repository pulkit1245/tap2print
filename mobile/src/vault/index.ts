import {
  EncryptedVault,
  type Clock,
  type FileSystem,
  type KeyStore
} from "@tap2print/shared";
import { NobleCrypto } from "./crypto";
import { ExpoVaultFileSystem } from "./filesystem";
import { SecureStoreKeyStore } from "./keystore";

export { NobleCrypto } from "./crypto";
export { SecureStoreKeyStore } from "./keystore";
export { ExpoVaultFileSystem } from "./filesystem";

export interface VaultFactoryOptions {
  readonly keyStore?: KeyStore;
  readonly fileSystem?: FileSystem;
  readonly clock?: Clock;
}

export function createVault(options: VaultFactoryOptions = {}): EncryptedVault {
  const crypto = new NobleCrypto();
  return new EncryptedVault({
    crypto,
    keyStore: options.keyStore ?? new SecureStoreKeyStore(crypto),
    fileSystem: options.fileSystem ?? new ExpoVaultFileSystem(),
    clock: options.clock ?? { now: () => new Date() }
  });
}

/** App-wide Vault singleton. The only local document store on Android. */
export const vault = createVault();
