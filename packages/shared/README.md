# @tap2print/shared — encrypted local Vault

Platform-neutral TypeScript Vault for encrypted local document copies on Tap2Print clients.
Android (React Native / Expo dev build) uses it today; Electron will use the same implementation
later. The backend is not involved in local storage.

The Vault stores only ciphertext on disk. Plaintext is accepted and returned in memory only. There
is intentionally **no export, share, copy-out, or raw-file API**. `openForPrint()` is the only read
path.

## API

```ts
export interface Vault {
  store(jobId: string, source: ByteSource, options: StoreOptions): Promise<void>;
  openForPrint(jobId: string): Promise<Uint8Array>;
  purge(jobId: string): Promise<void>;
  purgeExpired(now: Date): Promise<PurgeResult>;
  sweepOnStartup(): Promise<PurgeResult>;
}

type ByteSource = Uint8Array | ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;

interface StoreOptions {
  expiresAt: Date;          // copied from the download-authorization response
  checksumSha256: string;   // SHA-256 hex of the whole plaintext
  sizeBytes?: number;       // optional server size; must match when supplied
}

interface PurgeResult {
  purgedJobIds: readonly string[];
}
```

### Usage

```ts
const crypto = new WebCryptoCrypto();
const vault = new EncryptedVault({
  crypto,
  keyStore,      // platform-backed KeyStore
  fileSystem,    // platform FileSystem
  clock          // injected Clock, UTC
});

const authorization = await api.downloadAuthorization(jobId, deviceId);
const response = await fetch(authorization.url);
await vault.store(jobId, response.body!, {
  expiresAt: new Date(authorization.expiresAt),
  checksumSha256: authorization.checksumSha256,
  sizeBytes: authorization.sizeBytes
});

const pdf = await vault.openForPrint(jobId); // authenticated plaintext, memory only
await sendToPrinter(pdf);                    // never persist this buffer

await vault.purge(jobId);                    // overwrite + delete + remove key
```

`store()` accepts bytes, a WHATWG `ReadableStream`, or any async iterable. It streams into fixed
64 KiB chunks, so the whole plaintext is never assembled on disk.

## Platform interfaces

All platform-specific behavior is injected. The Vault itself has no filesystem, keystore, logging,
or network dependencies.

| Interface | Responsibility |
| --- | --- |
| `KeyStore` | Generate random data keys; wrap with the OS-held master key; persist/remove wrapped keys. |
| `FileSystem` | Atomic temp write/rename, read, list, delete, best-effort overwrite-and-delete. |
| `Clock` | Injected UTC time. No bare `Date.now()` in the Vault. |
| `Crypto` | Random bytes, SHA-256, AES-256-GCM encrypt/decrypt (tag appended). |

`MemoryFileSystem`, `MemoryKeyStore` and `WebCryptoCrypto` are included for tests and prototypes.
`NodeFileSystem` is exported from `@tap2print/shared/node` for Node/Electron.

Android adapter guidance: keep the master key in Android Keystore through a native module (or
expo-secure-store holding only a master-key-wrapped blob) and implement `KeyStore` wrapping there.
The unwrapped master key must never be written to disk or placed in app-level preferences.
Electron can implement the same interface with `safeStorage`.

## On-disk format

For each job the Vault writes two opaque-keyed files:

- ciphertext data file: `T2PVLT` header (version + chunk size), then records of
  `12-byte fresh random IV || AES-256-GCM ciphertext || 16-byte tag`;
- plaintext metadata sidecar: `jobId`, `expiresAt`, `size`, `checksum`, `chunkSize`, `chunkCount`.
  It contains **no filename**.

The wrapped data key lives in the injected `KeyStore`, keyed by `jobId`. A fresh random 256-bit data
key is generated for every stored document.

AAD for each chunk binds the job id, chunk index, server checksum, expiry, and chunk size. A
reordered chunk, a chunk moved to another job, a flipped byte, a truncated body, or an edited
sidecar therefore fails the GCM tag or the final checksum. A bad tag throws `VaultTamperError` and
no partial plaintext is returned.

### Atomic commit

1. Encrypt and stream into a temp file while hashing the plaintext incrementally.
2. Verify the plaintext SHA-256 against the server checksum. On mismatch delete the temp file and
   throw `VaultChecksumMismatchError`.
3. Write metadata to a temp file, rename the data file into place, store the wrapped data key, then
   rename the metadata sidecar last as the commit point.
4. Any failure removes temps and any partially committed data; startup also deletes leftover temps.

## Retention and purge

- `openForPrint()` refuses missing, expired (`expiresAt <= clock.now()`) or tampered items.
- `purge()` overwrites the ciphertext on a best-effort basis, deletes data and metadata, and
  **always removes the wrapped data key**, even if a file operation fails.
- `purgeExpired(now)` deletes only items expired at or before `now`.
- `sweepOnStartup()` deletes crash-leftover temp files and then runs `purgeExpired(clock.now())`.

## Threat model

### Protects against

- Offline access to the local storage directory: a copied data file or a pulled filesystem image
  without access to the OS keystore does not expose document contents.
- Silent corruption, bit flips, truncation, chunk reordering, and moving a ciphertext between jobs:
  all are detected before any plaintext is returned.
- Sidecar tampering (for example extending `expiresAt`): the chunk AAD covers expiry and checksum,
  so authentication fails.
- Substitution/corruption during download: the plaintext must match the SHA-256 from
  `download-authorization` before anything is committed.
- Expired local copies: reads are refused and sweeps delete them.
- Accidental plaintext persistence by the Vault: the Vault never writes plaintext to disk and has
  no export/share API.

### Does not protect against

- A compromised OS, root/jailbreak, malware with the app's identity, a compromised hardware
  keystore, or memory scraping while `openForPrint()` plaintext is in RAM.
- A malicious or compromised server. Level 1 protects local copies only; the server still sees
  plaintext during upload. Level 2 end-to-end encryption is interface-only and off.
- A malicious source that supplies both the file and its checksum. The checksum detects corruption;
  it is only a trust anchor when it comes from the authenticated `download-authorization` response
  over TLS.
- Callers that take the returned plaintext and write it to disk, hand it to another app, screenshot
  it, or leave it in a printer spooler. The no-export rule is an API boundary, not OS enforcement.
- Metadata leakage: `jobId`, size, expiry and checksum remain visible in the sidecar. No filename is
  stored.
- Rollback/replay of an older valid ciphertext, denial of service, deletion by a local attacker, or
  traffic/access-pattern side channels.
- Reliable physical erasure. Overwrite-before-delete is best effort; SSD wear leveling, journaling,
  copy-on-write filesystems and Android flash may retain old blocks.
- Loss of the OS master key: wrapped data keys and therefore documents become unrecoverable by
  design.
- The Vault never logs keys, contents, or paths with filenames, but application code must not log
  the plaintext returned by `openForPrint()` either.

### Level 2 (future)

`src/e2ee.ts` defines `DevicePublicKey` and `WrappedKey` behind
`E2EE_FEATURE_FLAG = { enabled: false, level: 2 }`. There is no Level 2 logic in this package yet.

## Tests

```bash
cd packages/shared
npm install
npm test          # Vitest: in-memory adapters + a real-filesystem suite
npm run typecheck
```

Coverage includes 0 B, 1 B, exact-chunk and large multi-chunk roundtrips; ciphertext contains no
plaintext marker; flipped byte, reordered chunks, cross-job swap and sidecar tampering rejected;
expired reads refused; checksum mismatch leaves nothing on disk; purge/expiry/startup sweep delete
only the intended items; crash mid-write leaves no readable partial file.
