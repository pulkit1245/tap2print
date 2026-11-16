import {
  isServerConvertedKind,
  resolveUploadContentType,
  uploadKind,
  type UploadKind
} from "@tap2print/shared";
import { PDFDocument } from "pdf-lib";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const PAGE_MARGIN = 24;
const MAX_IMAGE_DIMENSION = 2400;

export type UploadErrorCode =
  | "unsupported"
  | "legacy-doc"
  | "too-large"
  | "unreadable"
  | "encrypted";

export class UploadFileError extends Error {
  readonly code: UploadErrorCode;

  constructor(code: UploadErrorCode, message: string) {
    super(message);
    this.name = "UploadFileError";
    this.code = code;
  }
}

export interface PreparedUpload {
  readonly id: string;
  readonly file: File;
  readonly name: string;
  readonly sizeBytes: number;
  readonly contentType: string;
  readonly kind: UploadKind;
  /** null when the page count is only known after server-side conversion. */
  readonly pageCount: number | null;
  readonly pageCountEstimated: boolean;
}

export interface BuiltPdf {
  readonly bytes: Uint8Array;
  readonly pageCount: number;
}

export interface UploadPartPayload {
  readonly filename: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export function newUploadId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function prepareUpload(
  file: File,
  maxFileSizeMb: number
): Promise<PreparedUpload> {
  const contentType = resolveUploadContentType(file.name, file.type);
  if (!contentType) {
    throw new UploadFileError("unsupported", "Unsupported file type.");
  }
  const kind = uploadKind(contentType);
  if (!kind) {
    throw new UploadFileError("unsupported", "Unsupported file type.");
  }
  if (file.size > maxFileSizeMb * 1024 * 1024) {
    throw new UploadFileError("too-large", "File is larger than the shop limit.");
  }

  const base = {
    id: newUploadId(),
    file,
    name: file.name || "document",
    sizeBytes: file.size,
    contentType,
    kind
  };

  if (kind === "pdf") {
    let pageCount: number;
    try {
      const bytes = await file.arrayBuffer();
      const pdf = await PDFDocument.load(bytes);
      pageCount = pdf.getPageCount();
    } catch (error) {
      const encrypted =
        error instanceof Error && /encrypt/i.test(error.message);
      throw new UploadFileError(
        encrypted ? "encrypted" : "unreadable",
        encrypted ? "Encrypted PDFs are not supported." : "This PDF could not be read."
      );
    }
    return { ...base, pageCount, pageCountEstimated: false };
  }

  if (kind === "image") {
    await validateImage(file);
    return { ...base, pageCount: 1, pageCountEstimated: false };
  }

  if (isServerConvertedKind(kind)) {
    return { ...base, pageCount: null, pageCountEstimated: true };
  }

  throw new UploadFileError("unsupported", "Unsupported file type.");
}

async function validateImage(file: File): Promise<void> {
  if (typeof createImageBitmap !== "function") {
    return;
  }
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (bitmap.width < 1 || bitmap.height < 1) {
      throw new Error("Empty image");
    }
    bitmap.close();
  } catch {
    throw new UploadFileError("unreadable", "This image could not be read.");
  }
}

export async function imageToJpeg(file: File): Promise<Uint8Array> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new UploadFileError("unreadable", "Images cannot be processed here.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UploadFileError("unreadable", "This image could not be read.");
  }
  try {
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height)
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new UploadFileError("unreadable", "Images cannot be processed here.");
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(new Error("encode failed"))),
        "image/jpeg",
        0.92
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

/**
 * Prepares the bytes to upload for one file. PDFs and already-normalized image
 * PDFs go as-is; office and text documents are uploaded raw and converted to
 * PDF by the backend.
 */
export async function buildUploadPart(item: PreparedUpload): Promise<UploadPartPayload> {
  if (item.kind === "pdf") {
    return {
      filename: item.name,
      contentType: "application/pdf",
      bytes: new Uint8Array(await item.file.arrayBuffer())
    };
  }
  if (item.kind === "image") {
    const built = await buildImagePdf(item.file);
    return {
      filename: `${stripExtension(item.name)}.pdf`,
      contentType: "application/pdf",
      bytes: built.bytes
    };
  }
  if (isServerConvertedKind(item.kind)) {
    return {
      filename: item.name,
      contentType: item.contentType,
      bytes: new Uint8Array(await item.file.arrayBuffer())
    };
  }
  throw new Error(`Unsupported file kind for upload: ${item.kind}`);
}

/** Builds the ordered list of server-merged parts for a combined job. */
export async function buildCombinedParts(
  items: readonly PreparedUpload[]
): Promise<UploadPartPayload[]> {
  if (items.length === 0) {
    throw new Error("At least one file is required");
  }
  const parts: UploadPartPayload[] = [];
  for (const item of items) {
    parts.push(await buildUploadPart(item));
  }
  return parts;
}

/** Client-side PDF merge for PDFs and normalized images only. */
export async function buildMergedPdf(
  items: readonly PreparedUpload[]
): Promise<BuiltPdf> {
  if (items.length === 0) {
    throw new Error("At least one file is required");
  }
  const output = await PDFDocument.create();
  for (const item of items) {
    if (item.kind === "pdf") {
      const source = await PDFDocument.load(await item.file.arrayBuffer());
      const copied = await output.copyPages(source, source.getPageIndices());
      for (const page of copied) {
        output.addPage(page);
      }
    } else if (item.kind === "image") {
      const jpeg = await imageToJpeg(item.file);
      const image = await output.embedJpg(jpeg);
      const layout = fitImage(image.width, image.height);
      const page = output.addPage([layout.pageWidth, layout.pageHeight]);
      page.drawImage(image, {
        x: layout.x,
        y: layout.y,
        width: layout.width,
        height: layout.height
      });
    } else {
      throw new Error(`Unsupported file kind for client merge: ${item.kind}`);
    }
  }
  const bytes = await output.save();
  return { bytes, pageCount: output.getPageCount() };
}

export async function buildImagePdf(file: File): Promise<BuiltPdf> {
  const output = await PDFDocument.create();
  const jpeg = await imageToJpeg(file);
  const image = await output.embedJpg(jpeg);
  const layout = fitImage(image.width, image.height);
  const page = output.addPage([layout.pageWidth, layout.pageHeight]);
  page.drawImage(image, {
    x: layout.x,
    y: layout.y,
    width: layout.width,
    height: layout.height
  });
  const bytes = await output.save();
  return { bytes, pageCount: output.getPageCount() };
}

function fitImage(width: number, height: number) {
  const landscape = width > height;
  const pageWidth = landscape ? A4_HEIGHT : A4_WIDTH;
  const pageHeight = landscape ? A4_WIDTH : A4_HEIGHT;
  const maxWidth = pageWidth - PAGE_MARGIN * 2;
  const maxHeight = pageHeight - PAGE_MARGIN * 2;
  const scale = Math.min(maxWidth / width, maxHeight / height);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  return {
    pageWidth,
    pageHeight,
    width: drawWidth,
    height: drawHeight,
    x: (pageWidth - drawWidth) / 2,
    y: (pageHeight - drawHeight) / 2
  };
}

function stripExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}
