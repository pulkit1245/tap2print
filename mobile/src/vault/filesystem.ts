import type { FileSystem, WritableFile } from "@tap2print/shared";
import { Directory, File, Paths } from "expo-file-system";

const VAULT_DIRECTORY = "tap2print-vault";

/**
 * Vault file storage. Keys are opaque names (`v1.data.<jobId>` etc.); no user
 * filename is ever used. Writes use a native FileHandle so ciphertext is
 * streamed in 64 KiB chunks and never buffered wholesale in JS.
 */
export class ExpoVaultFileSystem implements FileSystem {
  private readonly root = new Directory(Paths.document, VAULT_DIRECTORY);

  async openWrite(key: string): Promise<WritableFile> {
    this.ensureRoot();
    const file = this.fileFor(key);
    file.create({ overwrite: true, intermediates: true });
    const handle = file.open();
    let closed = false;
    return {
      write: async (data: Uint8Array): Promise<void> => {
        if (closed) throw new Error("File is closed");
        await handle.writeBytes(data);
      },
      close: async (): Promise<void> => {
        if (closed) return;
        closed = true;
        handle.close();
      }
    };
  }

  async read(key: string): Promise<Uint8Array | null> {
    const file = this.fileFor(key);
    if (!file.exists) return null;
    return file.bytes();
  }

  async rename(fromKey: string, toKey: string): Promise<void> {
    const from = this.fileFor(fromKey);
    if (!from.exists) throw new Error("File not found");
    await from.move(this.fileFor(toKey), { overwrite: true });
  }

  async delete(key: string): Promise<void> {
    const file = this.fileFor(key);
    if (file.exists) file.delete();
  }

  async exists(key: string): Promise<boolean> {
    return this.fileFor(key).exists;
  }

  async list(prefix: string): Promise<readonly string[]> {
    this.ensureRoot();
    return this.root
      .list()
      .filter(
        (entry): entry is File =>
          entry instanceof File || typeof (entry as unknown as File).bytes === "function"
      )
      .map((entry) => entry.name)
      .filter((name) => name.startsWith(prefix))
      .sort();
  }

  async secureDelete(key: string): Promise<void> {
    const file = this.fileFor(key);
    if (!file.exists) return;
    const size = file.size;
    if (size > 0) {
      const handle = file.open();
      try {
        const zeros = new Uint8Array(64 * 1024);
        let remaining = size;
        while (remaining > 0) {
          const length = Math.min(zeros.length, remaining);
          await handle.writeBytes(zeros.subarray(0, length));
          remaining -= length;
        }
      } finally {
        handle.close();
      }
    }
    file.delete();
  }

  private ensureRoot(): void {
    this.root.create({ intermediates: true, idempotent: true });
  }

  private fileFor(key: string): File {
    if (!key || key.includes("\0") || key.includes("/")) {
      throw new Error("Invalid vault key");
    }
    return new File(this.root, key);
  }
}
