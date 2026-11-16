import type { DeviceResponse, Tap2PrintApi } from "@tap2print/shared";

const PREFIX = "tap2print.device.";
const inFlight = new Map<string, Promise<DeviceResponse>>();

/**
 * Device ids are not secrets, but keep them scoped per shop. Registration is
 * idempotent in practice: an existing unrevoked device is reused.
 */
export async function ensureDevice(
  api: Tap2PrintApi,
  shopId: string,
  deviceName: string
): Promise<DeviceResponse> {
  const existing = inFlight.get(shopId);
  if (existing) {
    return existing;
  }
  const run = (async () => {
    const stored = readDeviceId(shopId);
    if (stored) {
      const devices = await api.devices.list(shopId);
      const match = devices.content.find((device) => device.id === stored && !device.revokedAt);
      if (match) {
        try {
          return await api.devices.heartbeat(match.id);
        } catch {
          return match;
        }
      }
    }
    const created = await api.devices.register(shopId, {
      platform: "WEB",
      name: deviceName.slice(0, 120)
    });
    writeDeviceId(shopId, created.id);
    return created;
  })().finally(() => {
    inFlight.delete(shopId);
  });
  inFlight.set(shopId, run);
  return run;
}

export function readDeviceId(shopId: string): string | null {
  try {
    return localStorage.getItem(`${PREFIX}${shopId}`);
  } catch {
    return null;
  }
}

export function writeDeviceId(shopId: string, deviceId: string): void {
  try {
    localStorage.setItem(`${PREFIX}${shopId}`, deviceId);
  } catch {
    // Device ids are a convenience; registration still works without persistence.
  }
}

export function forgetDeviceId(shopId: string): void {
  try {
    localStorage.removeItem(`${PREFIX}${shopId}`);
  } catch {
    // Ignore unavailable storage.
  }
}

export function browserDeviceName(): string {
  if (typeof navigator === "undefined") {
    return "Web browser";
  }
  const platform = navigator.userAgent.includes("Mac")
    ? "Mac"
    : navigator.userAgent.includes("Windows")
      ? "Windows"
      : navigator.userAgent.includes("Android")
        ? "Android"
        : "Web";
  return `${platform} browser`;
}
