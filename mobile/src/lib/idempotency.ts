import * as Crypto from "expo-crypto";

export function newIdempotencyKey(): string {
  try {
    return Crypto.randomUUID();
  } catch {
    const bytes = Crypto.getRandomBytes(16);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
}
