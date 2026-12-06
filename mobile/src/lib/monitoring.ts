import { SENTRY_DSN } from "@/config";

export interface ErrorContext {
  readonly where?: string;
  readonly [key: string]: unknown;
}

type ErrorReporter = (error: unknown, context?: ErrorContext) => void;

/**
 * Sentry-ready seam. Keep this module dependency-free so a release can install
 * `@sentry/react-native` and call `setErrorReporter(Sentry.captureException)`
 * from `initMonitoring()` without touching screens.
 */
let reporter: ErrorReporter = (error, context) => {
  if (__DEV__) {
    console.warn("Unhandled app error", context?.where ?? "", error);
  }
};

export function setErrorReporter(next: ErrorReporter): void {
  reporter = next;
}

export function reportError(error: unknown, context?: ErrorContext): void {
  try {
    reporter(error, context);
  } catch {
    // Reporting must never break the app.
  }
}

export function initMonitoring(): void {
  if (!SENTRY_DSN) {
    return;
  }
  // Intentionally no hard dependency here. Add Sentry.init(...) and
  // setErrorReporter(Sentry.captureException) when the SDK is installed.
  if (__DEV__) {
    console.info("Sentry DSN configured; install @sentry/react-native to enable it.");
  }
}
