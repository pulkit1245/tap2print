import { describe, expect, it } from "vitest";
import {
  CHUNK_SIZE,
  EncryptedVault,
  MemoryFileSystem,
  MemoryKeyStore,
  WebCryptoCrypto,
  VaultChecksumMismatchError,
  VaultExpiredError,
  VaultNotFoundError,
  VaultTamperError
} from "../src/index";
import {
  DATA_PREFIX,
  HEADER_LENGTH,
  IV_LENGTH,
  META_PREFIX,
  TAG_LENGTH,
  TMP_PREFIX
} from "../src/format";
import {
  containsBytes,
  FixedClock,
  makeVault,
  patternBytes,
  sha256Hex,
  writeFile
} from "./helpers";

function future(clock: FixedClock, milliseconds = 60_000): Date {
  return new Date(clock.now().getTime() + milliseconds);
}

async function store(
  vault: EncryptedVault,
  clock: FixedClock,
  jobId: string,
  bytes: Uint8Array,
  expiresAt = future(clock)
): Promise<void> {
  await vault.store(jobId, bytes, {
    expiresAt,
    checksumSha256: sha256Hex(bytes)
  });
}

describe("EncryptedVault roundtrip", () => {
  const cases = [
    { name: "0 B", size: 0 },
    { name: "1 B", size: 1 },
    { name: "exactly one chunk", size: CHUNK_SIZE },
    { name: "large multi-chunk", size: CHUNK_SIZE * 8 + 137 }
  ];

  for (const testCase of cases) {
    it(`roundtrips ${testCase.name}`, async () => {
      const { vault, fs, keyStore, clock } = makeVault();
      const plaintext = patternBytes(testCase.size, testCase.size + 7);

      await store(vault, clock, "job-roundtrip", plaintext);

      const opened = await vault.openForPrint("job-roundtrip");
      expect(Buffer.from(opened).equals(Buffer.from(plaintext))).toBe(true);

      expect(await fs.list(DATA_PREFIX)).toHaveLength(1);
      expect(await fs.list(META_PREFIX)).toHaveLength(1);
      expect(await fs.list(TMP_PREFIX)).toHaveLength(0);
      expect(await keyStore.listDataKeys()).toEqual(["job-roundtrip"]);
    });
  }

  it("roundtrips a streamed input", async () => {
    const { vault, clock } = makeVault();
    const plaintext = patternBytes(CHUNK_SIZE * 3 + 11, 99);
    const parts: Uint8Array[] = [];
    for (let offset = 0; offset < plaintext.length; offset += 4096) {
      parts.push(plaintext.slice(offset, offset + 4096));
    }
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(part);
        controller.close();
      }
    });

    await vault.store("job-stream", source, {
      expiresAt: future(clock),
      checksumSha256: sha256Hex(plaintext)
    });

    const opened = await vault.openForPrint("job-stream");
    expect(Buffer.from(opened).equals(Buffer.from(plaintext))).toBe(true);
  });
});

describe("EncryptedVault confidentiality", () => {
  it("never writes a plaintext marker to any on-disk byte", async () => {
    const { vault, fs, clock } = makeVault();
    const marker = new TextEncoder().encode(
      "TOP_SECRET_PLAINTEXT_MARKER_7f3ac91d"
    );
    const plaintext = patternBytes(CHUNK_SIZE + 512, 5);
    plaintext.set(marker, 0);
    plaintext.set(marker, Math.floor(CHUNK_SIZE / 2));
    plaintext.set(marker, plaintext.length - marker.length);

    const jobId = "job-marker";
    await store(vault, clock, jobId, plaintext);

    const keys = await fs.list("");
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const bytes = await fs.read(key);
      expect(bytes).not.toBeNull();
      expect(containsBytes(bytes!, marker)).toBe(false);
    }
    expect(keys.some((key) => key.includes("filename"))).toBe(false);
  });
});

describe("EncryptedVault integrity", () => {
  it("rejects a single flipped ciphertext byte", async () => {
    const { vault, fs, clock } = makeVault();
    const plaintext = patternBytes(CHUNK_SIZE + 25, 11);
    await store(vault, clock, "job-flip", plaintext);

    const [dataKey] = await fs.list(DATA_PREFIX);
    const ciphertext = (await fs.read(dataKey!))!.slice();
    const flipIndex = ciphertext.length - 5;
    ciphertext[flipIndex] = (ciphertext[flipIndex] ?? 0) ^ 0xff;
    await writeFile(fs, dataKey!, ciphertext);

    await expect(vault.openForPrint("job-flip")).rejects.toBeInstanceOf(
      VaultTamperError
    );
  });

  it("rejects reordered chunks", async () => {
    const { vault, fs, clock } = makeVault();
    const plaintext = patternBytes(CHUNK_SIZE * 3 + 9, 13);
    await store(vault, clock, "job-reorder", plaintext);

    const [dataKey] = await fs.list(DATA_PREFIX);
    const ciphertext = (await fs.read(dataKey!))!.slice();
    const recordLength = IV_LENGTH + TAG_LENGTH + CHUNK_SIZE;
    const first = ciphertext.slice(
      HEADER_LENGTH,
      HEADER_LENGTH + recordLength
    );
    const second = ciphertext.slice(
      HEADER_LENGTH + recordLength,
      HEADER_LENGTH + recordLength * 2
    );
    ciphertext.set(second, HEADER_LENGTH);
    ciphertext.set(first, HEADER_LENGTH + recordLength);
    await writeFile(fs, dataKey!, ciphertext);

    await expect(vault.openForPrint("job-reorder")).rejects.toBeInstanceOf(
      VaultTamperError
    );
  });

  it("rejects a ciphertext file swapped between two job ids", async () => {
    const { vault, fs, clock } = makeVault();
    const firstPlaintext = patternBytes(CHUNK_SIZE + 30, 17);
    const secondPlaintext = patternBytes(CHUNK_SIZE + 31, 19);
    await store(vault, clock, "job-a", firstPlaintext);
    await store(vault, clock, "job-b", secondPlaintext);

    const dataKeys = await fs.list(DATA_PREFIX);
    const keyA = dataKeys.find((key) => key.endsWith("job-a"))!;
    const keyB = dataKeys.find((key) => key.endsWith("job-b"))!;
    const ciphertextA = (await fs.read(keyA))!;
    await writeFile(fs, keyB, ciphertextA);

    await expect(vault.openForPrint("job-b")).rejects.toBeInstanceOf(
      VaultTamperError
    );
  });

  it("rejects a tampered metadata sidecar", async () => {
    const { vault, fs, clock } = makeVault();
    const plaintext = patternBytes(42, 23);
    await store(vault, clock, "job-meta", plaintext);

    const [metaKey] = await fs.list(META_PREFIX);
    const metadata = JSON.parse(
      new TextDecoder().decode((await fs.read(metaKey!))!)
    ) as Record<string, unknown>;
    metadata.expiresAt = "2099-01-01T00:00:00.000Z";
    await writeFile(
      fs,
      metaKey!,
      new TextEncoder().encode(JSON.stringify(metadata))
    );

    await expect(vault.openForPrint("job-meta")).rejects.toBeInstanceOf(
      VaultTamperError
    );
  });

  it("refuses an expired file", async () => {
    const { vault, clock } = makeVault();
    const plaintext = patternBytes(128, 29);
    const expiresAt = future(clock, 1_000);
    await store(vault, clock, "job-expired", plaintext, expiresAt);

    clock.advance(1_000);

    await expect(vault.openForPrint("job-expired")).rejects.toBeInstanceOf(
      VaultExpiredError
    );
  });

  it("leaves nothing on disk after a checksum mismatch", async () => {
    const { vault, fs, keyStore, clock } = makeVault();
    const plaintext = patternBytes(4096, 31);

    await expect(
      vault.store("job-bad-checksum", plaintext, {
        expiresAt: future(clock),
        checksumSha256: "00".repeat(32)
      })
    ).rejects.toBeInstanceOf(VaultChecksumMismatchError);

    expect(await fs.list("")).toEqual([]);
    expect(await keyStore.listDataKeys()).toEqual([]);
    await expect(vault.openForPrint("job-bad-checksum")).rejects.toBeInstanceOf(
      VaultNotFoundError
    );
  });
});

describe("EncryptedVault retention", () => {
  it("purgeExpired deletes only expired items", async () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const { vault, fs, keyStore, clock } = makeVault(now);
    await store(vault, clock, "job-expired", patternBytes(100, 2), new Date(now.getTime() - 1));
    await store(vault, clock, "job-live", patternBytes(100, 3), future(clock));

    const result = await vault.purgeExpired(now);

    expect(result.purgedJobIds).toEqual(["job-expired"]);
    await expect(vault.openForPrint("job-expired")).rejects.toBeInstanceOf(
      VaultNotFoundError
    );
    expect(await vault.openForPrint("job-live")).toEqual(
      patternBytes(100, 3)
    );
    expect(await fs.list(DATA_PREFIX)).toHaveLength(1);
    expect(await fs.list(META_PREFIX)).toHaveLength(1);
    expect(await keyStore.listDataKeys()).toEqual(["job-live"]);
  });

  it("startup sweep removes temp leftovers and only expired items", async () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const { vault, fs, keyStore, clock } = makeVault(now);
    await store(vault, clock, "job-expired", patternBytes(50, 4), new Date(now.getTime() - 5));
    await store(vault, clock, "job-live", patternBytes(50, 5), future(clock));
    const leftoverKey = `${TMP_PREFIX}crash-leftover`;
    await writeFile(fs, leftoverKey, patternBytes(17, 6));

    const result = await vault.sweepOnStartup();

    expect(result.purgedJobIds).toEqual(["job-expired"]);
    expect(await fs.exists(leftoverKey)).toBe(false);
    await expect(vault.openForPrint("job-expired")).rejects.toBeInstanceOf(
      VaultNotFoundError
    );
    expect(await vault.openForPrint("job-live")).toEqual(patternBytes(50, 5));
    expect(await keyStore.listDataKeys()).toEqual(["job-live"]);
  });

  it("purge removes ciphertext, metadata and the data key", async () => {
    const { vault, fs, keyStore, clock } = makeVault();
    await store(vault, clock, "job-purge", patternBytes(2048, 8));

    await vault.purge("job-purge");
    await vault.purge("job-purge");

    expect(await fs.list(DATA_PREFIX)).toEqual([]);
    expect(await fs.list(META_PREFIX)).toEqual([]);
    expect(await keyStore.listDataKeys()).toEqual([]);
  });
});

class CrashingFileSystem extends MemoryFileSystem {
  override async openWrite(key: string) {
    const writer = await super.openWrite(key);
    let writes = 0;
    return {
      write: async (data: Uint8Array): Promise<void> => {
        writes += 1;
        if (writes > 1) throw new Error("simulated crash mid-write");
        await writer.write(data);
      },
      close: async (): Promise<void> => {
        await writer.close();
      }
    };
  }
}

describe("EncryptedVault crash safety", () => {
  it("a crash mid-write leaves no readable partial file", async () => {
    const crypto = new WebCryptoCrypto();
    const fs = new CrashingFileSystem();
    const keyStore = new MemoryKeyStore(crypto);
    const clock = new FixedClock(new Date("2026-01-01T00:00:00.000Z"));
    const vault = new EncryptedVault({ keyStore, fileSystem: fs, clock, crypto });
    const plaintext = patternBytes(CHUNK_SIZE * 2, 41);

    await expect(
      vault.store("job-crash", plaintext, {
        expiresAt: future(clock),
        checksumSha256: sha256Hex(plaintext)
      })
    ).rejects.toBeTruthy();

    expect(await fs.list(TMP_PREFIX)).toEqual([]);
    await expect(vault.openForPrint("job-crash")).rejects.toBeInstanceOf(
      VaultNotFoundError
    );

    const hardCrashTemp = `${TMP_PREFIX}hard-crash-leftover`;
    await writeFile(fs, hardCrashTemp, patternBytes(64, 42));
    await vault.sweepOnStartup();
    expect(await fs.exists(hardCrashTemp)).toBe(false);
  });
});
