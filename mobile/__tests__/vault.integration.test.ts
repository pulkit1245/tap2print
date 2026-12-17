/// <reference types="jest" />
import { sha256 } from "@noble/hashes/sha2.js";
import {
  EncryptedVault,
  MemoryFileSystem,
  VaultChecksumMismatchError,
  VaultExpiredError,
  VaultNotFoundError,
  VaultTamperError
} from "@tap2print/shared";
import * as SecureStore from "expo-secure-store";
import { NobleCrypto } from "@/vault/crypto";
import { SecureStoreKeyStore } from "@/vault/keystore";

const JOB_ID = "64b7f0a1c2d3e4f5a6b7c8d9";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function setup(now = new Date("2026-12-16T10:00:00Z")) {
  const secure = SecureStore as unknown as { __store: Map<string, string> };
  secure.__store.clear();
  const crypto = new NobleCrypto();
  const fileSystem = new MemoryFileSystem();
  const keyStore = new SecureStoreKeyStore(crypto);
  const clock = { now: () => now };
  const vault = new EncryptedVault({ crypto, fileSystem, keyStore, clock });
  return { vault, fileSystem, keyStore, clock };
}

const plaintext = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const checksum = toHex(sha256(plaintext));

describe("Vault with the Android keystore mocked", () => {
  it("stores only ciphertext, keeps keys in SecureStore, and roundtrips", async () => {
    const { vault, fileSystem, keyStore } = setup();
    await vault.store(JOB_ID, plaintext, {
      expiresAt: new Date("2026-12-17T10:00:00Z"),
      checksumSha256: checksum,
      sizeBytes: plaintext.length
    });

    const files = fileSystem.snapshot();
    const ciphertext = files.get(`v1.data.${JOB_ID}`);
    expect(ciphertext).toBeDefined();
    expect(Array.from(ciphertext ?? [])).not.toEqual(Array.from(plaintext));

    const wrapped = (SecureStore as unknown as { __store: Map<string, string> }).__store;
    expect(wrapped.has("tap2print.vault.master")).toBe(true);
    expect(wrapped.has(`tap2print.vault.key.${JOB_ID}`)).toBe(true);
    expect([...wrapped.values()].some((value) => value.includes("PDF-1.7"))).toBe(false);

    expect(await keyStore.listDataKeys()).toEqual([JOB_ID]);
    expect(Array.from(await vault.openForPrint(JOB_ID))).toEqual(Array.from(plaintext));
  });

  it("rejects a checksum mismatch and leaves nothing behind", async () => {
    const { vault, fileSystem } = setup();
    await expect(
      vault.store(JOB_ID, plaintext, {
        expiresAt: new Date("2026-12-17T10:00:00Z"),
        checksumSha256: "0".repeat(64)
      })
    ).rejects.toBeInstanceOf(VaultChecksumMismatchError);
    expect(fileSystem.snapshot().size).toBe(0);
  });

  it("refuses expired items and purges them on sweep", async () => {
    const { vault, fileSystem, keyStore, clock } = setup();
    await vault.store(JOB_ID, plaintext, {
      expiresAt: new Date("2026-12-16T10:05:00Z"),
      checksumSha256: checksum
    });
    clock.now = () => new Date("2026-12-16T10:06:00Z");
    await expect(vault.openForPrint(JOB_ID)).rejects.toBeInstanceOf(VaultExpiredError);

    const result = await vault.sweepOnStartup();
    expect(result.purgedJobIds).toContain(JOB_ID);
    expect(fileSystem.snapshot().size).toBe(0);
    expect(await keyStore.loadDataKey(JOB_ID)).toBeNull();
  });

  it("detects ciphertext tampering", async () => {
    const { vault, fileSystem } = setup();
    await vault.store(JOB_ID, plaintext, {
      expiresAt: new Date("2026-12-17T10:00:00Z"),
      checksumSha256: checksum
    });
    const writer = await fileSystem.openWrite(`v1.data.${JOB_ID}`);
    await writer.write(new Uint8Array(32));
    await writer.close();

    await expect(vault.openForPrint(JOB_ID)).rejects.toBeInstanceOf(VaultTamperError);
  });

  it("purge removes the encrypted file and the wrapped key", async () => {
    const { vault, fileSystem, keyStore } = setup();
    await vault.store(JOB_ID, plaintext, {
      expiresAt: new Date("2026-12-17T10:00:00Z"),
      checksumSha256: checksum
    });
    await vault.purge(JOB_ID);
    expect(fileSystem.snapshot().size).toBe(0);
    expect(await keyStore.loadDataKey(JOB_ID)).toBeNull();
    await expect(vault.openForPrint(JOB_ID)).rejects.toBeInstanceOf(VaultNotFoundError);
  });
});
