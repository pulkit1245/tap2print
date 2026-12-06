import type {
  PrintOptionsRequest,
  PublicUploadPartRequest,
  PublicUploadRequest,
  UploadKind
} from "@tap2print/shared";

export interface UploadItemMeta {
  readonly kind: UploadKind;
  readonly label: string;
  readonly contentType: string;
}

/** Strips the last extension so image labels can become `.jpg` PDF part names. */
export function stripExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * Maps an item to the filename and content type sent to the server. Images are
 * normalized to JPEG on-device; office/text files keep their original type and
 * are converted by the backend.
 */
export function partFileMeta(item: UploadItemMeta): {
  filename: string;
  contentType: string;
} {
  if (item.kind === "image") {
    return {
      filename: `${stripExtension(item.label) || "photo"}.jpg`,
      contentType: "image/jpeg"
    };
  }
  return { filename: item.label, contentType: item.contentType };
}

/**
 * Builds the create-upload body. A single file uses the plain upload contract;
 * two or more files are sent as ordered parts so the backend converts each one
 * and merges them into a single PDF with one page count and price.
 */
export function buildCreateUploadBody(params: {
  parts: readonly PublicUploadPartRequest[];
  options: PrintOptionsRequest;
  scheduledFor?: string | undefined;
  customerLabel?: string | undefined;
  timestamp?: number | undefined;
}): PublicUploadRequest {
  const parts = params.parts;
  if (parts.length === 0) {
    throw new Error("At least one file is required");
  }
  const shared = {
    options: params.options,
    ...(params.scheduledFor ? { scheduledFor: params.scheduledFor } : {}),
    ...(params.customerLabel ? { customerLabel: params.customerLabel } : {})
  };
  if (parts.length === 1) {
    const single = parts[0] as PublicUploadPartRequest;
    return {
      filename: single.filename,
      contentType: single.contentType,
      sizeBytes: single.sizeBytes,
      ...shared
    };
  }
  const totalBytes = parts.reduce((sum, part) => sum + part.sizeBytes, 0);
  return {
    filename: `tap2print-${params.timestamp ?? Date.now()}.pdf`,
    contentType: "application/pdf",
    sizeBytes: totalBytes,
    ...shared,
    parts: [...parts]
  };
}

/** Sums locally known page counts and reports whether any part is pending conversion. */
export function knownPageTotals(
  items: readonly { readonly pageCount: number | null }[]
): { totalPages: number; unknownPages: boolean } {
  let totalPages = 0;
  let unknownPages = false;
  for (const item of items) {
    if (item.pageCount === null) {
      unknownPages = true;
    } else {
      totalPages += item.pageCount;
    }
  }
  return { totalPages, unknownPages };
}
