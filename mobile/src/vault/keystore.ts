import type { Crypto, KeyStore } from "@tap2print/shared";
import * as SecureStore from "expo-secure-store";
import { base64ToBytes, bytesToBase64 } from "@/lib/base64";

const MASTER_KEY_ID = "tap2print.vault.master";
const INDEX_ID = "tap2print.vault.keyIndex";
const KEY_PREFIX = "tap2print.vault.key.";
const AAD_PREFIX = "v1.keywrap.";
const IV_LENGTH = 12;
const encoder = new TextEncoder();

function assertJobId(jobId: string): void {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(jobId)) {
    throw new Error("Invalid job id");
  }
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.length + right.length);
  out.set(left, 0);
  out.set(right, left.length);
  return out;
}

/**
 * Android-backed custody: the 256-bit master key and every wrapped per-job data
 * key live in expo-secure-store, which is backed by the Android Keystore. No
 * unwrapped key is ever written to the filesystem.
 */
export class SecureStoreKeyStore implements KeyStore {
  constructor(private readonly crypto: Crypto) {}

  async generateDataKey(): Promise<Uint8Array> {
    return this.crypto.randomBytes(32);
  }

  async storeDataKey(jobId: string, dataKey: Uint8Array): Promise<void> {
    assertJobId(jobId);
    if (dataKey.length !== 32) throw new Error("Invalid data key");
    const master = await this.masterKey();
    try {
      const iv = this.crypto.randomBytes(IV_LENGTH);
      const wrapped = await this.crypto.aesGcmEncrypt(
        master,
        iv,
        dataKey,
        encoder.encode(`${AAD_PREFIX}${jobId}`)
      );
      await SecureStore.setItemAsync(
        `${KEY_PREFIX}${jobId}`,
        bytesToBase64(concat(iv, wrapped))
      );
      await this.addToIndex(jobId);
    } finally {
      master.fill(0);
    }
  }

  async loadDataKey(jobId: string): Promise<Uint8Array | null> {
    assertJobId(jobId);
    const blob = await SecureStore.getItemAsync(`${KEY_PREFIX}${jobId}`);
    if (!blob) return null;
    const bytes = base64ToBytes(blob);
    if (bytes.length <= IV_LENGTH) throw new Error("Corrupt wrapped key");
    const iv = bytes.slice(0, IV_LENGTH);
    const wrapped = bytes.slice(IV_LENGTH);
    const master = await this.masterKey();
    try {
      return await this.crypto.aesGcmDecrypt(
        master,
        iv,
        wrapped,
        encoder.encode(`${AAD_PREFIX}${jobId}`)
      );
    } finally {
      master.fill(0);
    }
  }

  async removeDataKey(jobId: string): Promise<void> {
    assertJobId(jobId);
    await SecureStore.deleteItemAsync(`${KEY_PREFIX}${jobId}`);
    const entries = await this.readIndex();
    const next = entries.filter((entry) => entry !== jobId);
    if (next.length !== entries.length) {
      await this.writeIndex(next);
    }
  }

  async listDataKeys(): Promise<readonly string[]> {
    return this.readIndex();
  }

  private async masterKey(): Promise<Uint8Array> {
    const stored = await SecureStore.getItemAsync(MASTER_KEY_ID);
    if (stored) {
      const bytes = base64ToBytes(stored);
      if (bytes.length !== 32) throw new Error("Corrupt vault master key");
      return bytes;
    }
    const created = this.crypto.randomBytes(32);
    await SecureStore.setItemAsync(MASTER_KEY_ID, bytesToBase64(created));
    return created;
  }

  private async readIndex(): Promise<string[]> {
    const raw = await SecureStore.getItemAsync(INDEX_ID);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((value): value is string => typeof value === "string");
    } catch {
      return [];
    }
  }

  private async addToIndex(jobId: string): Promise<void> {
    const entries = await this.readIndex();
    if (!entries.includes(jobId)) {
      entries.push(jobId);
      await this.writeIndex(entries);
    }
  }

  private async writeIndex(entries: string[]): Promise<void> {
    await SecureStore.setItemAsync(INDEX_ID, JSON.stringify(entries));
  }
}
