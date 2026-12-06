const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

/** Accepts a raw token, a /s/{token} URL, or a tap2print://s/{token} link. */
export function extractShopToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const path = trimmed.match(/\/s\/([A-Za-z0-9_-]{16,128})/);
  if (path?.[1]) return path[1];
  return TOKEN.test(trimmed) ? trimmed : null;
}

/** Accepts a raw token, /track/{token}, or a deep link. */
export function extractTrackingToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const path = trimmed.match(/\/track\/([A-Za-z0-9_-]{16,128})/);
  if (path?.[1]) return path[1];
  return TOKEN.test(trimmed) ? trimmed : null;
}
