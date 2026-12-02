import Constants from "expo-constants";

type ExpoExtra = {
  readonly apiBaseUrl?: string;
  readonly appLinkHost?: string;
  readonly appEnv?: string;
  readonly sentryDsn?: string | null;
};

const extra = (Constants.expoConfig?.extra ?? {}) as ExpoExtra;

function trimBase(value: string): string {
  return value.replace(/\/+$/, "");
}

export const API_BASE_URL = trimBase(
  process.env.EXPO_PUBLIC_API_BASE_URL ??
    extra.apiBaseUrl ??
    "http://10.0.2.2:8080"
);

export const APP_LINK_HOST =
  process.env.APP_LINK_HOST ?? extra.appLinkHost ?? "tap2print.example.com";

export const APP_ENV = process.env.APP_ENV ?? extra.appEnv ?? "development";

export const SENTRY_DSN =
  process.env.EXPO_PUBLIC_SENTRY_DSN ?? extra.sentryDsn ?? null;

export const IS_PRODUCTION = APP_ENV === "production";

export const APP_NAME = "Tap2Print";
