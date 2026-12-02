import { gcm } from "@noble/ciphers/aes.js";
import { sha256 as nobleSha256 } from "@noble/hashes/sha2.js";
import type { Crypto, Sha256 } from "@tap2print/shared";
import * as ExpoCrypto from "expo-crypto";

/**
 * Hermes does not ship crypto.subtle, so the Vault uses audited pure-JS
 * primitives. Randomness still comes from the platform CSPRNG.
 */
export class NobleCrypto implements Crypto {
  randomBytes(length: number): Uint8Array {
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new Error("Invalid random length");
    }
    return ExpoCrypto.getRandomBytes(length);
  }

  async sha256(data: Uint8Array): Promise<Uint8Array> {
    return nobleSha256(data);
  }

  createSha256(): Sha256 {
    const hash = nobleSha256.create();
    let finished = false;
    return {
      update: (data: Uint8Array): void => {
        if (finished) throw new Error("SHA-256 digest already finished");
        hash.update(data);
      },
      digest: async (): Promise<Uint8Array> => {
        if (finished) throw new Error("SHA-256 digest already finished");
        finished = true;
        return hash.digest();
      }
    };
  }

  async aesGcmEncrypt(
    key: Uint8Array,
    iv: Uint8Array,
    plaintext: Uint8Array,
    aad: Uint8Array
  ): Promise<Uint8Array> {
    return gcm(key, iv, aad).encrypt(plaintext);
  }

  async aesGcmDecrypt(
    key: Uint8Array,
    iv: Uint8Array,
    ciphertext: Uint8Array,
    aad: Uint8Array
  ): Promise<Uint8Array> {
    return gcm(key, iv, aad).decrypt(ciphertext);
  }
}
