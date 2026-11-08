import { assertJobId, concatBytes, utf8 } from "../format";
import type {
  Crypto,
  FileSystem,
  KeyStore,
  WritableFile
} from "../types";

/** In-memory FileSystem for tests and local simulations. */
export class MemoryFileSystem implements FileSystem {
  private readonly files = new Map<string, Uint8Array>();

  async openWrite(key: string): Promise<WritableFile> {
    this.files.set(key, new Uint8Array(0));
    let open = true;
    return {
      write: async (data: Uint8Array): Promise<void> => {
        if (!open) throw new Error("File is closed");
        const existing = this.files.get(key) ?? new Uint8Array(0);
        this.files.set(key, concatBytes([existing, data]));
      },
      close: async (): Promise<void> => {
        open = false;
      }
    };
  }

  async read(key: string): Promise<Uint8Array | null> {
    const value = this.files.get(key);
    return value ? value.slice() : null;
  }

  async rename(fromKey: string, toKey: string): Promise<void> {
    const value = this.files.get(fromKey);
    if (!value) throw new Error("File not found");
    this.files.delete(fromKey);
    this.files.set(toKey, value);
  }

  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    return this.files.has(key);
  }

  async list(prefix: string): Promise<readonly string[]> {
    return [...this.files.keys()].filter((key) => key.startsWith(prefix)).sort();
  }

  async secureDelete(key: string): Promise<void> {
    const value = this.files.get(key);
    if (value) value.fill(0);
    this.files.delete(key);
  }

  /** Test helper: a defensive copy of all stored files. */
  snapshot(): ReadonlyMap<string, Uint8Array> {
    const copy = new Map<string, Uint8Array>();
    for (const [key, value] of this.files) copy.set(key, value.slice());
    return copy;
  }
}

/**
 * In-memory KeyStore for tests. The master key only ever exists in this
 * object's memory; wrapped data keys are held in a map.
 */
export class MemoryKeyStore implements KeyStore {
  private readonly masterKey: Uint8Array;
  private readonly wrappedKeys = new Map<string, Uint8Array>();

  constructor(private readonly crypto: Crypto) {
    this.masterKey = crypto.randomBytes(32);
  }

  async generateDataKey(): Promise<Uint8Array> {
    return this.crypto.randomBytes(32);
  }

  async storeDataKey(jobId: string, dataKey: Uint8Array): Promise<void> {
    assertJobId(jobId);
    if (dataKey.length !== 32) throw new Error("Invalid data key");
    const iv = this.crypto.randomBytes(12);
    const wrapped = await this.crypto.aesGcmEncrypt(
      this.masterKey,
      iv,
      dataKey,
      utf8(`v1.keywrap.${jobId}`)
    );
    this.wrappedKeys.set(jobId, concatBytes([iv, wrapped]));
  }

  async loadDataKey(jobId: string): Promise<Uint8Array | null> {
    assertJobId(jobId);
    const blob = this.wrappedKeys.get(jobId);
    if (!blob) return null;
    if (blob.length < 12) throw new Error("Corrupt wrapped key");
    const iv = blob.slice(0, 12);
    const wrapped = blob.slice(12);
    return this.crypto.aesGcmDecrypt(
      this.masterKey,
      iv,
      wrapped,
      utf8(`v1.keywrap.${jobId}`)
    );
  }

  async removeDataKey(jobId: string): Promise<void> {
    assertJobId(jobId);
    this.wrappedKeys.delete(jobId);
  }

  async listDataKeys(): Promise<readonly string[]> {
    return [...this.wrappedKeys.keys()];
  }
}
