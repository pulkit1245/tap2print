/** Resolve a pasted shop QR URL, tracking URL, or raw QR token into an app route. */
export function resolveCustomerQrTarget(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes("/")) {
    try {
      const url = new URL(
        /^https?:\/\//i.test(trimmed) ? trimmed : `http://placeholder/${trimmed.replace(/^\/+/, "")}`
      );
      const match = url.pathname.match(/^\/(s|track)\/([^/?#]+)\/?$/);
      const route = match?.[1];
      const rawToken = match?.[2];
      if (!route || !rawToken) {
        return null;
      }
      const token = decodeURIComponent(rawToken).trim();
      return token ? `/${route}/${encodeURIComponent(token)}` : null;
    } catch {
      return null;
    }
  }

  if (/\s/.test(trimmed)) {
    return null;
  }
  return `/s/${encodeURIComponent(trimmed)}`;
}
