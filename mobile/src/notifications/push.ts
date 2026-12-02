import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { useEffect, useRef } from "react";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false
  })
});

/**
 * Requests permission and returns the Android FCM token. Only the device token
 * is registered; payloads never contain filenames, sizes, checksums or URLs.
 */
export async function getFcmToken(): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  try {
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== "granted") {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (permission.status !== "granted") return null;
    await Notifications.setNotificationChannelAsync("queue", {
      name: "Print queue",
      importance: Notifications.AndroidImportance.DEFAULT
    });
    const token = await Notifications.getDevicePushTokenAsync();
    return typeof token.data === "string" ? token.data : null;
  } catch {
    return null;
  }
}

/**
 * FCM is a wake-up hint only. The payload carries opaque status fields; the
 * screen reconciles through REST. No document information is read or logged.
 */
export function useFcmWakeup(onWake: () => void): void {
  const wakeRef = useRef(onWake);

  useEffect(() => {
    wakeRef.current = onWake;
  }, [onWake]);

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data;
      if (data && typeof data === "object" && ("jobId" in data || "status" in data)) {
        wakeRef.current();
      }
    });
    const response = Notifications.addNotificationResponseReceivedListener((event) => {
      const data = event.notification.request.content.data;
      if (data && typeof data === "object" && ("jobId" in data || "status" in data)) {
        wakeRef.current();
      }
    });
    return () => {
      received.remove();
      response.remove();
    };
  }, []);
}
