/// <reference types="node" />
import { existsSync } from "node:fs";
import type { ExpoConfig } from "expo/config";

const appEnv = process.env.APP_ENV ?? "development";
const isProduction = appEnv === "production";
const appLinkHost = process.env.APP_LINK_HOST ?? "tap2print.example.com";
const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL ??
  (isProduction ? "https://tap2print.example.com" : "http://10.0.2.2:8080");
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ??
  (existsSync("./google-services.json") ? "./google-services.json" : undefined);

const config: ExpoConfig = {
  name: "Tap2Print",
  slug: "tap2print",
  version: "1.0.0",
  orientation: "portrait",
  scheme: "tap2print",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  assetBundlePatterns: ["**/*"],
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.pulkit.tap2print",
    associatedDomains: [`applinks:${appLinkHost}`],
    infoPlist: {
      NSCameraUsageDescription:
        "Tap2Print uses the camera only to scan a print shop's QR code.",
      NSPhotoLibraryUsageDescription:
        "Tap2Print needs photo access to turn your images into a printable PDF.",
      UIFileSharingEnabled: false,
      LSSupportsOpeningDocumentsInPlace: false
    }
  },
  android: {
    package: "com.pulkit.tap2print",
    versionCode: 1,
    allowBackup: false,
    permissions: ["CAMERA", "POST_NOTIFICATIONS"],
    ...(googleServicesFile ? { googleServicesFile } : {}),
    ...(isProduction
      ? {
          blockedPermissions: [
            "android.permission.RECORD_AUDIO",
            "android.permission.SYSTEM_ALERT_WINDOW"
          ]
        }
      : {}),
    adaptiveIcon: {
      backgroundColor: "#0B6B5D",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png"
    },
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          {
            scheme: "https",
            host: appLinkHost,
            pathPrefix: "/s"
          },
          {
            scheme: "https",
            host: appLinkHost,
            pathPrefix: "/track"
          }
        ],
        category: ["BROWSABLE", "DEFAULT"]
      }
    ]
  },
  web: {
    bundler: "metro",
    favicon: "./assets/favicon.png"
  },
  plugins: [
    "expo-router",
    "./plugins/withAndroidReleaseSigning",
    "./plugins/withRoomProguardRules",
    "expo-secure-store",
    "@react-native-community/datetimepicker",
    "expo-background-task",
    [
      "expo-notifications",
      {
        color: "#0B6B5D",
        defaultChannel: "queue"
      }
    ],
    [
      "expo-camera",
      {
        cameraPermission:
          "Tap2Print uses the camera only to scan a print shop's QR code.",
        barcodeScannerEnabled: true
      }
    ],
    [
      "expo-image-picker",
      {
        photosPermission:
          "Tap2Print needs photo access to turn your images into a printable PDF."
      }
    ],
    [
      "expo-build-properties",
      {
        android: {
          usesCleartextTraffic: !isProduction,
          enableProguardInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true
        }
      }
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 180,
        resizeMode: "contain",
        backgroundColor: "#0B6B5D"
      }
    ]
  ],
  experiments: {
    typedRoutes: true,
    tsconfigPaths: true
  },
  extra: {
    apiBaseUrl,
    appLinkHost,
    appEnv,
    sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? null,
    eas: {
      projectId: "ff6c7eac-3166-4c67-9222-680540e625e9"
    }
  }
};

export default config;
