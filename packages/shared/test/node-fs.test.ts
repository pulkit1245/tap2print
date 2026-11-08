import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CHUNK_SIZE,
  EncryptedVault,
  MemoryKeyStore,
  WebCryptoCrypto
} from "../src/index";
import { NodeFileSystem } from "../src/adapters/node";
import {
  containsBytes,
  FixedClock,
  patternBytes,
  sha256Hex
} from "./helpers";

describe("EncryptedVault with the real filesystem", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(
      roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
    );
  });

  async function setup() {
    const root = await mkdtemp(join(tmpdir(), "tap2print-vault-"));
    roots.push(root);
    const crypto = new WebCryptoCrypto();
    const fileSystem = new NodeFileSystem(root);
    const keyStore = new MemoryKeyStore(crypto);
    const clock = new FixedClock(new Date("2026-01-01T00:00:00.000Z"));
    const vault = new EncryptedVault({ keyStore, fileSystem, clock, crypto });
    return { root, vault, keyStore, clock };
  }

  it("roundtrips a large file and stores no plaintext marker", async () => {
    const { root, vault, keyStore, clock } = await setup();
    const marker = new TextEncoder().encode("REAL_FS_PLAINTEXT_MARKER_0a1b2c");
    const plaintext = patternBytes(CHUNK_SIZE * 2 + 321, 77);
    plaintext.set(marker, 0);
    plaintext.set(marker, CHUNK_SIZE);
    plaintext.set(marker, plaintext.length - marker.length);

    await vault.store("job-real", plaintext, {
      expiresAt: new Date(clock.now().getTime() + 60_000),
      checksumSha256: sha256Hex(plaintext)
    });

    const opened = await vault.openForPrint("job-real");
    expect(Buffer.from(opened).equals(Buffer.from(plaintext))).toBe(true);

    const entries = await readdir(root);
    expect(entries.length).toBeGreaterThanOrEqual(2);
    for (const entry of entries) {
      const bytes = new Uint8Array(await readFile(join(root, entry)));
      expect(containsBytes(bytes, marker)).toBe(false);
    }

    await vault.purge("job-real");
    expect(await keyStore.listDataKeys()).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });

  it("leaves no files behind after a checksum mismatch", async () => {
    const { root, vault, keyStore, clock } = await setup();
    const plaintext = patternBytes(CHUNK_SIZE + 17, 78);

    await expect(
      vault.store("job-real-bad", plaintext, {
        expiresAt: new Date(clock.now().getTime() + 60_000),
        checksumSha256: "11".repeat(32)
      })
    ).rejects.toBeTruthy();

    expect(await keyStore.listDataKeys()).toEqual([]);
    expect(await readdir(root)).toEqual([]);
  });
});
