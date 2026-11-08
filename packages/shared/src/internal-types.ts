/** Metadata stored in the plaintext sidecar. It never contains a filename. */
export interface VaultMetadata {
  readonly version: 1;
  readonly jobId: string;
  readonly expiresAt: string;
  readonly size: number;
  readonly checksum: string;
  readonly chunkSize: number;
  readonly chunkCount: number;
}
