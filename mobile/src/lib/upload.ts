import { fetch as expoFetch } from "expo/fetch";

/** PUTs bytes straight to a presigned URL. The URL is never stored or logged. */
export async function putToPresignedUrl(
  url: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const response = await expoFetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: bytes as unknown as BodyInit
  });
  if (!response.ok) {
    throw new Error(`Upload failed (${response.status})`);
  }
}

/** Backwards-compatible wrapper for PDF-only callers. */
export async function putPdfToPresignedUrl(
  url: string,
  bytes: Uint8Array
): Promise<void> {
  return putToPresignedUrl(url, bytes, "application/pdf");
}
