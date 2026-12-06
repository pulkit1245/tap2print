import * as SecureStore from "expo-secure-store";

const PREFIX = "tap2print.pickup.";

function keyFor(trackingToken: string): string {
  return `${PREFIX}${trackingToken}`;
}

/** Pickup codes are shown once by the server; keep them in SecureStore. */
export async function savePickupCode(
  trackingToken: string,
  code: string
): Promise<void> {
  try {
    await SecureStore.setItemAsync(keyFor(trackingToken), code);
  } catch {
    // The code is still shown once in the UI if storage is unavailable.
  }
}

export async function readPickupCode(
  trackingToken: string
): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(keyFor(trackingToken));
  } catch {
    return null;
  }
}

export async function clearPickupCode(trackingToken: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(keyFor(trackingToken));
  } catch {
    // Ignore unavailable storage.
  }
}
