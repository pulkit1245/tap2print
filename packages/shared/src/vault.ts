import type { VaultMetadata } from "./internal-types";
import {
  assertJobId,
  buildChunkAad,
  buildHeader,
  chunkCountFor,
  concatBytes,
  DATA_PREFIX,
  dataKeyFor,
  expectedCiphertextLength,
  HEADER_LENGTH,
  IV_LENGTH,
  jobIdFromMetaKey,
  META_PREFIX,
  metaKeyFor,
  normalizeChecksum,
  parseHeader,
  parseMetadata,
  plaintextLengthOfChunk,
  serializeMetadata,
  TAG_LENGTH,
  tempKey,
  timingSafeHexEqual,
  toHex,
  TMP_PREFIX,
  CHUNK_SIZE
} from "./format";
import {
  VaultChecksumMismatchError,
  VaultError,
  VaultExpiredError,
  VaultNotFoundError,
  VaultTamperError,
  VaultValidationError,
  type ByteSource,
  type Clock,
  type Crypto,
  type FileSystem,
  type KeyStore,
  type PurgeResult,
  type StoreOptions,
  type Vault,
  type WritableFile
} from "./types";

export interface VaultDependencies {
  readonly keyStore: KeyStore;
  readonly fileSystem: FileSystem;
  readonly clock: Clock;
  readonly crypto: Crypto;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

async function* iterateSource(
  source: ByteSource
): AsyncGenerator<Uint8Array, void, unknown> {
  if (source instanceof Uint8Array) {
    yield source;
    return;
  }

  const maybeStream = source as ReadableStream<Uint8Array>;
  if (typeof maybeStream.getReader === "function") {
    const reader = maybeStream.getReader();
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        if (result.value && result.value.length > 0) yield result.value;
      }
    } finally {
      reader.releaseLock();
    }
    return;
  }

  const maybeIterable = source as AsyncIterable<Uint8Array>;
  if (typeof maybeIterable[Symbol.asyncIterator] === "function") {
    for await (const chunk of maybeIterable) yield chunk;
    return;
  }

  throw new VaultValidationError("Unsupported byte source");
}

/**
 * AES-256-GCM chunked local Vault.
 *
 * Layout: an 11-byte header followed by records of `12-byte IV || ciphertext ||
 * 16-byte tag`. Each chunk is bound with AAD to the job id, chunk index,
 * checksum, expiry and chunk size. A random 256-bit data key is generated per
 * stored document and wrapped by the injected OS-backed KeyStore.
 */
export class EncryptedVault implements Vault {
  private readonly keyStore: KeyStore;
  private readonly fileSystem: FileSystem;
  private readonly clock: Clock;
  private readonly crypto: Crypto;

  constructor(dependencies: VaultDependencies) {
    this.keyStore = dependencies.keyStore;
    this.fileSystem = dependencies.fileSystem;
    this.clock = dependencies.clock;
    this.crypto = dependencies.crypto;
  }

  async store(
    jobId: string,
    source: ByteSource,
    options: StoreOptions
  ): Promise<void> {
    assertJobId(jobId);
    if (!(options.expiresAt instanceof Date)) {
      throw new VaultValidationError("Invalid expiry");
    }
    const expiresAtMs = options.expiresAt.getTime();
    if (!Number.isFinite(expiresAtMs)) {
      throw new VaultValidationError("Invalid expiry");
    }
    if (
      options.sizeBytes !== undefined &&
      (!Number.isSafeInteger(options.sizeBytes) || options.sizeBytes < 0)
    ) {
      throw new VaultValidationError("Invalid size");
    }

    const checksum = normalizeChecksum(options.checksumSha256);
    const expiresAtIso = new Date(expiresAtMs).toISOString();
    const dataKey = await this.keyStore.generateDataKey();
    if (dataKey.length !== 32) {
      throw new VaultError("Vault store failed");
    }

    const tmpDataKey = tempKey(toHex(this.crypto.randomBytes(16)));
    const tmpMetaKey = tempKey(toHex(this.crypto.randomBytes(16)));

    let dataWriter: WritableFile | undefined;
    let metaWriter: WritableFile | undefined;
    let dataCommitted = false;
    let keyStored = false;
    let metaCommitted = false;

    try {
      dataWriter = await this.fileSystem.openWrite(tmpDataKey);
      await dataWriter.write(buildHeader());

      const hasher = this.crypto.createSha256();
      const chunkBuffer = new Uint8Array(CHUNK_SIZE);
      let filled = 0;
      let size = 0;
      let chunkCount = 0;

      const emitChunk = async (chunk: Uint8Array): Promise<void> => {
        const index = chunkCount;
        const iv = this.crypto.randomBytes(IV_LENGTH);
        const aad = buildChunkAad(jobId, index, checksum, expiresAtIso);
        const ciphertext = await this.crypto.aesGcmEncrypt(
          dataKey,
          iv,
          chunk,
          aad
        );
        if (!dataWriter) throw new VaultError("Vault store failed");
        await dataWriter.write(iv);
        await dataWriter.write(ciphertext);
        chunkCount += 1;
        size += chunk.length;
      };

      for await (const part of iterateSource(source)) {
        if (!(part instanceof Uint8Array)) {
          throw new VaultValidationError("Unsupported byte source");
        }
        hasher.update(part);
        let offset = 0;
        while (offset < part.length) {
          const take = Math.min(CHUNK_SIZE - filled, part.length - offset);
          chunkBuffer.set(part.subarray(offset, offset + take), filled);
          filled += take;
          offset += take;
          if (filled === CHUNK_SIZE) {
            await emitChunk(chunkBuffer);
            filled = 0;
          }
        }
      }
      if (filled > 0) await emitChunk(chunkBuffer.subarray(0, filled));

      await dataWriter.close();
      dataWriter = undefined;

      const actualChecksum = toHex(await hasher.digest());
      if (!timingSafeHexEqual(actualChecksum, checksum)) {
        throw new VaultChecksumMismatchError();
      }
      if (options.sizeBytes !== undefined && options.sizeBytes !== size) {
        throw new VaultChecksumMismatchError(
          "Downloaded document size mismatch"
        );
      }

      const metadata: VaultMetadata = {
        version: 1,
        jobId,
        expiresAt: expiresAtIso,
        size,
        checksum,
        chunkSize: CHUNK_SIZE,
        chunkCount
      };
      metaWriter = await this.fileSystem.openWrite(tmpMetaKey);
      await metaWriter.write(serializeMetadata(metadata));
      await metaWriter.close();
      metaWriter = undefined;

      await this.fileSystem.rename(tmpDataKey, dataKeyFor(jobId));
      dataCommitted = true;
      await this.keyStore.storeDataKey(jobId, dataKey);
      keyStored = true;
      await this.fileSystem.rename(tmpMetaKey, metaKeyFor(jobId));
      metaCommitted = true;
    } catch (error) {
      if (dataWriter) await dataWriter.close().catch(() => undefined);
      if (metaWriter) await metaWriter.close().catch(() => undefined);
      await this.fileSystem.delete(tmpDataKey).catch(() => undefined);
      await this.fileSystem.delete(tmpMetaKey).catch(() => undefined);
      if (dataCommitted) {
        await this.fileSystem.delete(dataKeyFor(jobId)).catch(() => undefined);
      }
      if (keyStored) {
        await this.keyStore.removeDataKey(jobId).catch(() => undefined);
      }
      if (metaCommitted) {
        await this.fileSystem.delete(metaKeyFor(jobId)).catch(() => undefined);
      }
      if (error instanceof VaultError) throw error;
      throw new VaultError("Vault store failed");
    } finally {
      dataKey.fill(0);
    }
  }

  async openForPrint(jobId: string): Promise<Uint8Array> {
    assertJobId(jobId);

    const metadataBytes = await this.fileSystem.read(metaKeyFor(jobId));
    if (!metadataBytes) throw new VaultNotFoundError();

    let metadata: VaultMetadata;
    try {
      metadata = parseMetadata(metadataBytes, jobId);
    } catch {
      throw new VaultTamperError();
    }

    const expiresAtMs = Date.parse(metadata.expiresAt);
    if (expiresAtMs <= this.clock.now().getTime()) {
      throw new VaultExpiredError();
    }

    let dataKey: Uint8Array | null;
    try {
      dataKey = await this.keyStore.loadDataKey(jobId);
    } catch {
      throw new VaultTamperError();
    }
    if (!dataKey || dataKey.length !== 32) throw new VaultTamperError();

    const ciphertext = await this.fileSystem.read(dataKeyFor(jobId));
    if (!ciphertext) {
      dataKey.fill(0);
      throw new VaultTamperError();
    }

    const parts: Uint8Array[] = [];
    try {
      parseHeader(ciphertext);
      if (metadata.chunkCount !== chunkCountFor(metadata.size)) {
        throw new VaultTamperError();
      }
      if (
        ciphertext.length !==
        expectedCiphertextLength(metadata.size, metadata.chunkCount)
      ) {
        throw new VaultTamperError();
      }

      const hasher = this.crypto.createSha256();
      let offset = HEADER_LENGTH;
      for (let index = 0; index < metadata.chunkCount; index += 1) {
        if (offset + IV_LENGTH > ciphertext.length) {
          throw new VaultTamperError();
        }
        const iv = ciphertext.subarray(offset, offset + IV_LENGTH);
        offset += IV_LENGTH;

        const plaintextLength = plaintextLengthOfChunk(
          index,
          metadata.size,
          metadata.chunkCount
        );
        const ciphertextLength = plaintextLength + TAG_LENGTH;
        if (offset + ciphertextLength > ciphertext.length) {
          throw new VaultTamperError();
        }
        const encrypted = ciphertext.subarray(
          offset,
          offset + ciphertextLength
        );
        offset += ciphertextLength;

        const aad = buildChunkAad(
          jobId,
          index,
          metadata.checksum,
          metadata.expiresAt
        );
        let plaintext: Uint8Array;
        try {
          plaintext = await this.crypto.aesGcmDecrypt(
            dataKey,
            iv,
            encrypted,
            aad
          );
        } catch {
          throw new VaultTamperError();
        }
        if (plaintext.length !== plaintextLength) {
          throw new VaultTamperError();
        }
        parts.push(plaintext);
        hasher.update(plaintext);
      }

      if (offset !== ciphertext.length) throw new VaultTamperError();

      const plaintext = concatBytes(parts);
      if (plaintext.length !== metadata.size) throw new VaultTamperError();
      const actualChecksum = toHex(await hasher.digest());
      if (!timingSafeHexEqual(actualChecksum, metadata.checksum)) {
        throw new VaultTamperError();
      }
      return plaintext;
    } catch (error) {
      for (const part of parts) part.fill(0);
      if (error instanceof VaultError) throw error;
      throw new VaultTamperError();
    } finally {
      dataKey.fill(0);
    }
  }

  async purge(jobId: string): Promise<void> {
    assertJobId(jobId);
    let failure: unknown;

    try {
      await this.fileSystem.secureDelete(dataKeyFor(jobId));
    } catch (error) {
      failure = error;
      try {
        await this.fileSystem.delete(dataKeyFor(jobId));
      } catch {
        // Keep the first failure.
      }
    }

    try {
      await this.fileSystem.delete(metaKeyFor(jobId));
    } catch (error) {
      failure ??= error;
    }

    try {
      await this.keyStore.removeDataKey(jobId);
    } catch (error) {
      failure ??= error;
    }

    if (failure) {
      if (failure instanceof VaultError) throw failure;
      throw new VaultError("Vault purge failed");
    }
  }

  async purgeExpired(now: Date): Promise<PurgeResult> {
    const nowMs = now.getTime();
    if (!Number.isFinite(nowMs)) {
      throw new VaultValidationError("Invalid expiry");
    }

    const keys = await this.fileSystem.list(META_PREFIX);
    const purgedJobIds: string[] = [];
    for (const key of keys) {
      const jobId = jobIdFromMetaKey(key);
      if (!jobId) continue;
      const bytes = await this.fileSystem.read(key);
      if (!bytes) continue;

      let metadata: VaultMetadata;
      try {
        metadata = parseMetadata(bytes, jobId);
      } catch {
        continue;
      }
      if (Date.parse(metadata.expiresAt) <= nowMs) {
        await this.purge(jobId);
        purgedJobIds.push(jobId);
      }
    }
    return { purgedJobIds };
  }

  async sweepOnStartup(): Promise<PurgeResult> {
    const leftovers = await this.fileSystem.list(TMP_PREFIX);
    for (const key of leftovers) {
      await this.fileSystem.delete(key);
    }
    return this.purgeExpired(this.clock.now());
  }
}

export const VAULT_KEY_PREFIXES = {
  data: DATA_PREFIX,
  metadata: META_PREFIX,
  temp: TMP_PREFIX
} as const;
