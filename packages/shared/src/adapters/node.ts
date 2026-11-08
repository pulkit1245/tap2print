import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  stat,
  unlink
} from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import type { FileSystem, WritableFile } from "../types";

function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error;
}

function isNotFound(error: unknown): boolean {
  return isErrnoException(error) && error.code === "ENOENT";
}

/**
 * Node/Electron main-process FileSystem adapter. Keys are relative opaque
 * names under a single vault root; user filenames are never used.
 */
export class NodeFileSystem implements FileSystem {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  async openWrite(key: string): Promise<WritableFile> {
    const full = this.pathFor(key);
    await mkdir(dirname(full), { recursive: true });
    const handle = await open(full, "w");
    let closed = false;
    return {
      write: async (data: Uint8Array): Promise<void> => {
        if (closed) throw new Error("File is closed");
        let offset = 0;
        while (offset < data.length) {
          const { bytesWritten } = await handle.write(
            data,
            offset,
            data.length - offset,
            null
          );
          if (bytesWritten <= 0) throw new Error("Short file write");
          offset += bytesWritten;
        }
      },
      close: async (): Promise<void> => {
        if (closed) return;
        closed = true;
        await handle.sync().catch(() => undefined);
        await handle.close();
      }
    };
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      const data = await readFile(this.pathFor(key));
      return new Uint8Array(data);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async rename(fromKey: string, toKey: string): Promise<void> {
    const to = this.pathFor(toKey);
    await mkdir(dirname(to), { recursive: true });
    await rename(this.pathFor(fromKey), to);
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.pathFor(key));
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.pathFor(key));
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  async list(prefix: string): Promise<readonly string[]> {
    try {
      const entries = await readdir(this.root);
      return entries.filter((entry) => entry.startsWith(prefix)).sort();
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }
  }

  async secureDelete(key: string): Promise<void> {
    const full = this.pathFor(key);
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      const info = await stat(full);
      if (!info.isFile()) return;
      handle = await open(full, "r+");
      const zeros = new Uint8Array(64 * 1024);
      let position = 0;
      while (position < info.size) {
        const length = Math.min(zeros.length, info.size - position);
        await handle.write(zeros, 0, length, position);
        position += length;
      }
      await handle.sync();
    } catch (error) {
      if (isNotFound(error)) return;
      // Overwrite is best effort; deletion below is still mandatory.
    } finally {
      if (handle) await handle.close().catch(() => undefined);
    }
    await this.delete(key);
  }

  private pathFor(key: string): string {
    if (!key || key.includes("\0")) throw new Error("Invalid vault key");
    const full = resolve(this.root, key);
    if (full !== this.root && !full.startsWith(`${this.root}${sep}`)) {
      throw new Error("Invalid vault key");
    }
    return full;
  }
}
