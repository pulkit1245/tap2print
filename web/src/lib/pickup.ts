const PREFIX = "tap2print.pickup.";

/** Pickup codes are shown once by the server; keep them for this tab only. */
export function savePickupCode(trackingToken: string, code: string): void {
  try {
    sessionStorage.setItem(`${PREFIX}${trackingToken}`, code);
  } catch {
    // Session storage can be unavailable; the code is still shown once in the UI.
  }
}

export function readPickupCode(trackingToken: string): string | null {
  try {
    return sessionStorage.getItem(`${PREFIX}${trackingToken}`);
  } catch {
    return null;
  }
}

export function clearPickupCode(trackingToken: string): void {
  try {
    sessionStorage.removeItem(`${PREFIX}${trackingToken}`);
  } catch {
    // Ignore unavailable storage.
  }
}
