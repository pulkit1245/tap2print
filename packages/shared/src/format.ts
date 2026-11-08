import type { VaultMetadata } from "./internal-types";
import { VaultTamperError, VaultValidationError } from "./types";

export const CHUNK_SIZE = 64 * 1024;
export const IV_LENGTH = 12;
export const TAG_LENGTH = 16;
export const VERSION = 1;

export const DATA_PREFIX = "v1.data.";
export const META_PREFIX = "v1.meta.";
export const TMP_PREFIX = "v1.tmp.";

const MAGIC = Uint8Array.from([0x54, 0x32, 0x50, 0x56, 0x4c, 0x54]); // "T2PVLT"
const AAD_PREFIX = new TextEncoder().encode("T2PVLT-AAD-v1");
export const HEADER_LENGTH = MAGIC.length + 1 + 4;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;

export function utf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.length;
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function writeU32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, false);
  return out;
}

export function readU32(data: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 4 > data.length) {
    throw new VaultTamperError();
  }
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
    offset,
    false
  );
}

export function toHex(data: Uint8Array): string {
  let out = "";
  for (const byte of data) out += byte.toString(16).padStart(2, "0");
  return out;
}

export function normalizeChecksum(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!CHECKSUM_PATTERN.test(normalized)) {
    throw new VaultValidationError("Invalid checksum");
  }
  return normalized;
}

export function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function assertJobId(jobId: string): void {
  if (!JOB_ID_PATTERN.test(jobId)) {
    throw new VaultValidationError("Invalid job id");
  }
}

export function dataKeyFor(jobId: string): string {
  return `${DATA_PREFIX}${jobId}`;
}

export function metaKeyFor(jobId: string): string {
  return `${META_PREFIX}${jobId}`;
}

export function tempKey(randomHex: string): string {
  return `${TMP_PREFIX}${randomHex}`;
}

export function jobIdFromMetaKey(key: string): string | null {
  if (!key.startsWith(META_PREFIX)) return null;
  const jobId = key.slice(META_PREFIX.length);
  return JOB_ID_PATTERN.test(jobId) ? jobId : null;
}

export function buildHeader(): Uint8Array {
  const out = new Uint8Array(HEADER_LENGTH);
  out.set(MAGIC, 0);
  out[MAGIC.length] = VERSION;
  new DataView(out.buffer).setUint32(MAGIC.length + 1, CHUNK_SIZE, false);
  return out;
}

export function parseHeader(data: Uint8Array): { chunkSize: number } {
  if (data.length < HEADER_LENGTH) throw new VaultTamperError();
  for (let i = 0; i < MAGIC.length; i += 1) {
    if (data[i] !== MAGIC[i]) throw new VaultTamperError();
  }
  if (data[MAGIC.length] !== VERSION) throw new VaultTamperError();
  const chunkSize = readU32(data, MAGIC.length + 1);
  if (chunkSize !== CHUNK_SIZE) throw new VaultTamperError();
  return { chunkSize };
}

export function chunkCountFor(size: number): number {
  if (!Number.isSafeInteger(size) || size < 0) throw new VaultTamperError();
  if (size === 0) return 0;
  return Math.ceil(size / CHUNK_SIZE);
}

export function expectedCiphertextLength(size: number, chunkCount: number): number {
  return (
    HEADER_LENGTH + chunkCount * (IV_LENGTH + TAG_LENGTH) + Math.max(size, 0)
  );
}

export function plaintextLengthOfChunk(
  index: number,
  size: number,
  chunkCount: number
): number {
  if (index < 0 || index >= chunkCount) throw new VaultTamperError();
  if (index < chunkCount - 1) return CHUNK_SIZE;
  return size - CHUNK_SIZE * (chunkCount - 1);
}

/**
 * Binds each ciphertext chunk to its job, position, server checksum, expiry and
 * the fixed chunk size. Swapping or reordering chunks, or editing the sidecar,
 * therefore fails the GCM tag.
 */
export function buildChunkAad(
  jobId: string,
  chunkIndex: number,
  checksum: string,
  expiresAtIso: string
): Uint8Array {
  const job = utf8(jobId);
  const checksumBytes = utf8(checksum);
  const expiryBytes = utf8(expiresAtIso);
  return concatBytes([
    AAD_PREFIX,
    writeU32(job.length),
    job,
    writeU32(chunkIndex),
    writeU32(checksumBytes.length),
    checksumBytes,
    writeU32(expiryBytes.length),
    expiryBytes,
    writeU32(CHUNK_SIZE)
  ]);
}

export function serializeMetadata(metadata: VaultMetadata): Uint8Array {
  return utf8(
    JSON.stringify({
      version: metadata.version,
      jobId: metadata.jobId,
      expiresAt: metadata.expiresAt,
      size: metadata.size,
      checksum: metadata.checksum,
      chunkSize: metadata.chunkSize,
      chunkCount: metadata.chunkCount
    })
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseMetadata(
  bytes: Uint8Array,
  expectedJobId: string
): VaultMetadata {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(bytes));
  } catch {
    throw new VaultTamperError();
  }
  if (!isRecord(parsed)) throw new VaultTamperError();

  const version = parsed.version;
  const jobId = parsed.jobId;
  const expiresAt = parsed.expiresAt;
  const size = parsed.size;
  const checksum = parsed.checksum;
  const chunkSize = parsed.chunkSize;
  const chunkCount = parsed.chunkCount;

  if (version !== VERSION) throw new VaultTamperError();
  if (jobId !== expectedJobId) throw new VaultTamperError();
  if (typeof expiresAt !== "string") throw new VaultTamperError();
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
    throw new VaultTamperError();
  }
  if (typeof checksum !== "string" || !CHECKSUM_PATTERN.test(checksum)) {
    throw new VaultTamperError();
  }
  if (chunkSize !== CHUNK_SIZE) throw new VaultTamperError();
  if (
    typeof chunkCount !== "number" ||
    !Number.isSafeInteger(chunkCount) ||
    chunkCount !== chunkCountFor(size)
  ) {
    throw new VaultTamperError();
  }

  const expiryMs = Date.parse(expiresAt);
  if (!Number.isFinite(expiryMs)) throw new VaultTamperError();

  return {
    version: VERSION,
    jobId,
    expiresAt,
    size,
    checksum,
    chunkSize,
    chunkCount
  };
}
