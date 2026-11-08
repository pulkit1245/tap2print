/**
 * Level 2 end-to-end encryption contracts.
 *
 * The feature flag is intentionally OFF and this module contains no
 * implementation. Level 1 (this package's Vault) protects local copies only;
 * it does not prevent the server from seeing plaintext during upload.
 */
export const E2EE_FEATURE_FLAG = Object.freeze({
  enabled: false as const,
  level: 2 as const
});

/** Public identity key published by a shopkeeper device. */
export interface DevicePublicKey {
  readonly keyId: string;
  readonly algorithm: "X25519";
  readonly publicKey: Uint8Array;
  readonly createdAt: Date;
}

/** A per-document data key wrapped for one device public key. */
export interface WrappedKey {
  readonly keyId: string;
  readonly algorithm: "X25519-HKDF-SHA256-AES-256-GCM";
  readonly ephemeralPublicKey: Uint8Array;
  readonly wrappedKey: Uint8Array;
}
