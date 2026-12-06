import type { DeviceResponse, Tap2PrintApi } from "@tap2print/shared";
import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import { getFcmToken } from "@/notifications/push";

const PREFIX = "tap2print.device.";
const inFlight = new Map<string, Promise<DeviceResponse>>();

function deviceName(): string {
  const name = Device.deviceName ?? Device.modelName ?? "Android device";
  return `${name}`.slice(0, 120);
}

export async function readStoredDeviceId(shopId: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(`${PREFIX}${shopId}`);
  } catch {
    return null;
  }
}

async function writeDeviceId(shopId: string, deviceId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(`${PREFIX}${shopId}`, deviceId);
  } catch {
    // Device ids are a convenience; registration still works without persistence.
  }
}

export async function forgetDeviceId(shopId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(`${PREFIX}${shopId}`);
  } catch {
    // Ignore unavailable storage.
  }
}

/**
 * Reuses an existing unrevoked device for this shop. The FCM token is supplied
 * at registration time only; there is no device PATCH endpoint yet.
 */
export async function ensureDevice(
  api: Tap2PrintApi,
  shopId: string
): Promise<DeviceResponse> {
  const existing = inFlight.get(shopId);
  if (existing) return existing;

  const run = (async () => {
    const stored = await readStoredDeviceId(shopId);
    if (stored) {
      const devices = await api.devices.list(shopId);
      const match = devices.content.find(
        (device) => device.id === stored && !device.revokedAt
      );
      if (match) {
        try {
          return await api.devices.heartbeat(match.id);
        } catch {
          return match;
        }
      }
    }
    const pushToken = await getFcmToken();
    const created = await api.devices.register(shopId, {
      platform: "ANDROID",
      name: deviceName(),
      ...(pushToken ? { pushToken } : {})
    });
    await writeDeviceId(shopId, created.id);
    return created;
  })().finally(() => {
    inFlight.delete(shopId);
  });

  inFlight.set(shopId, run);
  return run;
}
