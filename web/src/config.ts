const rawBase = import.meta.env.VITE_API_BASE_URL;

/**
 * Absolute same-origin by default: the Vite dev server proxies `/api` to the
 * backend so tokens never appear in a cross-origin URL and CORS stays narrow.
 * An absolute origin is required because the browser `Request` constructor
 * rejects relative URLs.
 */
export const API_BASE_URL =
  typeof rawBase === "string" && rawBase.length > 0
    ? rawBase.replace(/\/$/, "")
    : typeof window !== "undefined"
      ? window.location.origin
      : "";

export const APP_NAME = "Tap2Print";
