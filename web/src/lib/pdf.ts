import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfInfo {
  readonly pageCount: number;
  readonly bytes: ArrayBuffer;
}

/** Reads the page count locally; the file is not uploaded here. */
export async function readPdf(file: File): Promise<PdfInfo> {
  const bytes = await file.arrayBuffer();
  const document = await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
  try {
    return { pageCount: document.numPages, bytes };
  } finally {
    void document.destroy();
  }
}

export interface UploadProgress {
  readonly loaded: number;
  readonly total: number;
  readonly percent: number;
}

/**
 * PUTs the file straight to the presigned URL with progress. The URL is never
 * logged or persisted; only the raw bytes are sent.
 */
export function uploadToPresignedUrl(
  url: string,
  bytes: ArrayBuffer | Uint8Array,
  contentType: string,
  onProgress: (progress: UploadProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) {
        return;
      }
      onProgress({
        loaded: event.loaded,
        total: event.total,
        percent: Math.round((event.loaded / event.total) * 100)
      });
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload failed with status ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed"));
    xhr.onabort = () => reject(new DOMException("Upload aborted", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    const body = bytes instanceof Uint8Array ? new Uint8Array(bytes).buffer : bytes;
    xhr.send(body);
  });
}

/** Opens PDF bytes in a new tab via a temporary blob URL, without persisting it. */
export function openPdfPreview(bytes: ArrayBuffer): { url: string; revoke: () => void } {
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  return { url, revoke: () => URL.revokeObjectURL(url) };
}
