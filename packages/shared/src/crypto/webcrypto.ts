import { concatBytes } from "../format";
import type { Crypto as VaultCrypto, Sha256 } from "../types";

/**
 * Web Crypto implementation. Works in browsers, React Native runtimes that
 * expose `crypto.subtle`, and modern Node. Platform code may supply its own
 * Crypto adapter instead (for example a hardware-backed one).
 */
export class WebCryptoCrypto implements VaultCrypto {
  private readonly webCrypto: globalThis.Crypto;
  private readonly importedKeys = new WeakMap<
    Uint8Array,
    Map<string, Promise<globalThis.CryptoKey>>
  >();

  constructor(webCrypto: globalThis.Crypto = globalThis.crypto) {
    if (!webCrypto?.subtle) {
      throw new Error("Web Crypto is not available");
    }
    this.webCrypto = webCrypto;
  }

  randomBytes(length: number): Uint8Array {
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new Error("Invalid random length");
    }
    const out = new Uint8Array(length);
    this.webCrypto.getRandomValues(out);
    return out;
  }

  async sha256(data: Uint8Array): Promise<Uint8Array> {
    const digest = await this.webCrypto.subtle.digest(
      "SHA-256",
      data as unknown as BufferSource
    );
    return new Uint8Array(digest);
  }

  createSha256(): Sha256 {
    const parts: Uint8Array[] = [];
    let finished = false;
    return {
      update: (data: Uint8Array): void => {
        if (finished) throw new Error("SHA-256 digest already finished");
        parts.push(data.slice());
      },
      digest: async (): Promise<Uint8Array> => {
        if (finished) throw new Error("SHA-256 digest already finished");
        finished = true;
        return this.sha256(concatBytes(parts));
      }
    };
  }

  async aesGcmEncrypt(
    key: Uint8Array,
    iv: Uint8Array,
    plaintext: Uint8Array,
    aad: Uint8Array
  ): Promise<Uint8Array> {
    const cryptoKey = await this.importAesKey(key, "encrypt");
    const ciphertext = await this.webCrypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: iv as unknown as BufferSource,
        additionalData: aad as unknown as BufferSource,
        tagLength: 128
      },
      cryptoKey,
      plaintext as unknown as BufferSource
    );
    return new Uint8Array(ciphertext);
  }

  async aesGcmDecrypt(
    key: Uint8Array,
    iv: Uint8Array,
    ciphertext: Uint8Array,
    aad: Uint8Array
  ): Promise<Uint8Array> {
    const cryptoKey = await this.importAesKey(key, "decrypt");
    const plaintext = await this.webCrypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv as unknown as BufferSource,
        additionalData: aad as unknown as BufferSource,
        tagLength: 128
      },
      cryptoKey,
      ciphertext as unknown as BufferSource
    );
    return new Uint8Array(plaintext);
  }

  private importAesKey(
    raw: Uint8Array,
    usage: "encrypt" | "decrypt"
  ): Promise<globalThis.CryptoKey> {
    if (raw.length !== 32) throw new Error("AES-256 requires a 32-byte key");
    let byUsage = this.importedKeys.get(raw);
    if (!byUsage) {
      byUsage = new Map();
      this.importedKeys.set(raw, byUsage);
    }
    const cached = byUsage.get(usage);
    if (cached) return cached;
    const imported = this.webCrypto.subtle.importKey(
      "raw",
      raw as unknown as BufferSource,
      "AES-GCM",
      false,
      [usage]
    );
    byUsage.set(usage, imported);
    return imported;
  }
}
