export type UploadKind =
  | "pdf"
  | "image"
  | "text"
  | "docx"
  | "legacy-doc"
  | "odt"
  | "rtf"
  | "pptx"
  | "xlsx";

export const MAX_BATCH_FILES = 20;

export const UPLOAD_ACCEPT = [
  "application/pdf",
  ".pdf",
  "image/jpeg",
  ".jpg",
  ".jpeg",
  "image/png",
  ".png",
  "image/webp",
  ".webp",
  "text/plain",
  ".txt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".docx",
  "application/msword",
  ".doc",
  "application/vnd.oasis.opendocument.text",
  ".odt",
  "application/rtf",
  ".rtf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xlsx"
].join(",");

const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  txt: "text/plain",
  docx: DOCX,
  doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  pptx: PPTX,
  xlsx: XLSX
};

const SUPPORTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  DOCX,
  "application/msword",
  "application/vnd.oasis.opendocument.text",
  "application/rtf",
  PPTX,
  XLSX
]);

export function normalizeContentType(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let base = value.split(";")[0]?.trim().toLowerCase();
  if (!base) {
    return null;
  }
  if (base === "image/jpg") {
    base = "image/jpeg";
  } else if (base === "text/rtf") {
    base = "application/rtf";
  }
  return base;
}

export function extensionOf(fileName: string): string {
  const name = fileName.trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1) : "";
}

export function isLegacyDocFile(fileName: string, mimeType?: string | null): boolean {
  if (extensionOf(fileName) === "doc") {
    return true;
  }
  return normalizeContentType(mimeType) === "application/msword";
}

/**
 * Resolves the upload content type from the extension first, then the browser
 * MIME type. The server still validates magic bytes; this is only a UX hint.
 */
export function resolveUploadContentType(
  fileName: string,
  mimeType?: string | null
): string | null {
  const byExtension = MIME_BY_EXTENSION[extensionOf(fileName)];
  if (byExtension) {
    return byExtension;
  }
  const normalized = normalizeContentType(mimeType);
  if (normalized && SUPPORTED_MIME_TYPES.has(normalized)) {
    return normalized;
  }
  return null;
}

export function uploadKind(contentType: string | null | undefined): UploadKind | null {
  const normalized = normalizeContentType(contentType);
  switch (normalized) {
    case "application/pdf":
      return "pdf";
    case "image/jpeg":
    case "image/png":
    case "image/webp":
      return "image";
    case "text/plain":
      return "text";
    case DOCX:
      return "docx";
    case "application/msword":
      return "legacy-doc";
    case "application/vnd.oasis.opendocument.text":
      return "odt";
    case "application/rtf":
      return "rtf";
    case PPTX:
      return "pptx";
    case XLSX:
      return "xlsx";
    default:
      return null;
  }
}

/**
 * Every supported upload kind can take part in a combined job now that office
 * and text documents are converted server-side before merging.
 */
export function isMergeableKind(kind: UploadKind | null | undefined): boolean {
  return kind !== null && kind !== undefined;
}

/** Kinds converted to PDF by the backend instead of in the browser/app. */
export function isServerConvertedKind(kind: UploadKind | null | undefined): boolean {
  return (
    kind === "text" ||
    kind === "docx" ||
    kind === "legacy-doc" ||
    kind === "odt" ||
    kind === "rtf" ||
    kind === "pptx" ||
    kind === "xlsx"
  );
}
