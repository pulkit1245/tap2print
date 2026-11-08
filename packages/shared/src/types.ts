/**
 * Public contracts for the Tap2Print encrypted local Vault.
 *
 * The Vault only accepts and returns plaintext in memory. Platform-specific
 * storage, key custody, clock and cryptography are injected behind these
 * interfaces so the same implementation is used on Android and Electron.
 */

/** Plaintext input to the Vault: bytes, a WHATWG stream, or an async iterable. */
export type ByteSource =
  | Uint8Array
  | ReadableStream<Uint8Array>
  | AsyncIterable<Uint8Array>;

/** Server-supplied metadata captured from the download authorization response. */
export interface StoreOptions {
  /** Expiry copied from the server. The Vault refuses reads at or after this instant. */
  readonly expiresAt: Date;
  /** Lowercase or uppercase SHA-256 hex digest of the whole plaintext. */
  readonly checksumSha256: string;
  /** Optional size from the server; when present it must match the bytes received. */
  readonly sizeBytes?: number;
}

/** Result of an expiry sweep. Only opaque job ids, never filenames or paths. */
export interface PurgeResult {
  readonly purgedJobIds: readonly string[];
}

/**
 * Encrypted local document storage.
 *
 * There is deliberately no export, share, copy-out or "open raw" method.
 * `openForPrint` is the only read path and it always returns plaintext in
 * memory. Callers that need streaming to a printer must consume the returned
 * bytes directly and must not persist them.
 */
export interface Vault {
  /** Encrypt, verify against the server checksum, and atomically commit. */
  store(jobId: string, source: ByteSource, options: StoreOptions): Promise<void>;

  /** Decrypt a complete, authenticated document into memory for printing. */
  openForPrint(jobId: string): Promise<Uint8Array>;

  /** Best-effort overwrite + delete the ciphertext, then always remove the data key. */
  purge(jobId: string): Promise<void>;

  /** Purge items whose server expiry is at or before `now`. */
  purgeExpired(now: Date): Promise<PurgeResult>;

  /** Remove crash-leftover temp files and purge items expired as of the injected clock. */
  sweepOnStartup(): Promise<PurgeResult>;
}

/** Injectable time source. Implementations must return UTC instants. */
export interface Clock {
  now(): Date;
}

/** A handle returned by `FileSystem.openWrite`. */
export interface WritableFile {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

/**
 * Durable, opaque-keyed file storage.
 *
 * Keys never contain user filenames. Implementations must not log keys.
 * `secureDelete` should overwrite file contents with zeros (or random data)
 * before unlinking where the platform allows; otherwise it may fall back to
 * a normal delete.
 */
export interface FileSystem {
  openWrite(key: string): Promise<WritableFile>;
  read(key: string): Promise<Uint8Array | null>;
  rename(fromKey: string, toKey: string): Promise<void>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  list(prefix: string): Promise<readonly string[]>;
  secureDelete(key: string): Promise<void>;
}

/**
 * OS-backed custody for per-file data keys.
 *
 * The master key lives inside the platform keystore (Android Keystore /
 * expo-secure-store wrapper, Electron safeStorage later). It must never be
 * written to disk unwrapped. The Vault receives only unwrapped data keys in
 * memory and only for the duration of a store/open operation.
 */
export interface KeyStore {
  /** Generate a fresh random 256-bit data key in memory. */
  generateDataKey(): Promise<Uint8Array>;

  /** Wrap `dataKey` with the master key and persist the wrapped blob for `jobId`. */
  storeDataKey(jobId: string, dataKey: Uint8Array): Promise<void>;

  /** Unwrap and return the data key for `jobId`, or `null` when absent. */
  loadDataKey(jobId: string): Promise<Uint8Array | null>;

  /** Remove the wrapped data key for `jobId`. Idempotent. */
  removeDataKey(jobId: string): Promise<void>;

  /** List job ids that currently have a stored wrapped key. */
  listDataKeys(): Promise<readonly string[]>;
}

/** Incremental SHA-256 helper. `update` must copy the supplied bytes. */
export interface Sha256 {
  update(data: Uint8Array): void;
  digest(): Promise<Uint8Array>;
}

/** Platform cryptography. AES-GCM output includes the 16-byte authentication tag. */
export interface Crypto {
  randomBytes(length: number): Uint8Array;
  sha256(data: Uint8Array): Promise<Uint8Array>;
  createSha256(): Sha256;
  aesGcmEncrypt(
    key: Uint8Array,
    iv: Uint8Array,
    plaintext: Uint8Array,
    aad: Uint8Array
  ): Promise<Uint8Array>;
  aesGcmDecrypt(
    key: Uint8Array,
    iv: Uint8Array,
    ciphertext: Uint8Array,
    aad: Uint8Array
  ): Promise<Uint8Array>;
}

/** Base Vault error. Messages never include keys, contents or filenames. */
export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class VaultValidationError extends VaultError {
  constructor(message = "Invalid vault input") {
    super(message);
  }
}

export class VaultNotFoundError extends VaultError {
  constructor(message = "Vault item not found") {
    super(message);
  }
}

export class VaultExpiredError extends VaultError {
  constructor(message = "Vault item has expired") {
    super(message);
  }
}

/** A GCM tag, length, metadata or checksum failure. Never carries plaintext. */
export class VaultTamperError extends VaultError {
  constructor(message = "Vault item failed integrity checks") {
    super(message);
  }
}

/** The downloaded plaintext did not match the checksum from download-authorization. */
export class VaultChecksumMismatchError extends VaultError {
  constructor(message = "Downloaded document checksum mismatch") {
    super(message);
  }
}
