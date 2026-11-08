import { createHash } from "node:crypto";
import {
  EncryptedVault,
  MemoryFileSystem,
  MemoryKeyStore,
  WebCryptoCrypto
} from "../src/index";
import { toHex } from "../src/format";
import type { Clock, FileSystem } from "../src/types";

export class FixedClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = new Date(initial.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(value: Date): void {
    this.current = new Date(value.getTime());
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

export function makeVault(
  initialNow = new Date("2026-01-01T00:00:00.000Z")
): {
  crypto: WebCryptoCrypto;
  fs: MemoryFileSystem;
  keyStore: MemoryKeyStore;
  clock: FixedClock;
  vault: EncryptedVault;
} {
  const crypto = new WebCryptoCrypto();
  const fs = new MemoryFileSystem();
  const keyStore = new MemoryKeyStore(crypto);
  const clock = new FixedClock(initialNow);
  const vault = new EncryptedVault({
    keyStore,
    fileSystem: fs,
    clock,
    crypto
  });
  return { crypto, fs, keyStore, clock, vault };
}

export function sha256Hex(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function patternBytes(size: number, seed = 1): Uint8Array {
  const out = new Uint8Array(size);
  let value = seed;
  for (let i = 0; i < size; i += 1) {
    value = (value * 1103515245 + 12345) & 0x7fffffff;
    out[i] = value & 0xff;
  }
  return out;
}

export async function writeFile(
  fs: FileSystem,
  key: string,
  data: Uint8Array
): Promise<void> {
  const writer = await fs.openWrite(key);
  await writer.write(data);
  await writer.close();
}

export async function readFile(
  fs: FileSystem,
  key: string
): Promise<Uint8Array | null> {
  return fs.read(key);
}

export function containsBytes(
  haystack: Uint8Array,
  needle: Uint8Array
): boolean {
  if (needle.length === 0) return true;
  if (needle.length > haystack.length) return false;
  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
}

export function hex(bytes: Uint8Array): string {
  return toHex(bytes);
}
