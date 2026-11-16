import { strToU8, zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCombinedParts,
  buildImagePdf,
  buildMergedPdf,
  prepareUpload,
  type PreparedUpload
} from "./uploads";

const TINY_JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAACKADAAQAAAABAAAACAAAAAD/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwACAgICAgIDAgIDBQMDAwUGBQUFBQYIBgYGBgYICggICAgICAoKCgoKCgoKDAwMDAwMDg4ODg4PDw8PDw8PDw8P/9sAQwECAgIEBAQHBAQHEAsJCxAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQ/90ABAAB/9oADAMBAAIRAxEAPwD9kvs/ib/hKP7U+0n+y9v2f7HhcbcbvtG7ru3fLjONvbNdfuH96m9v+A1BX0tSrzWulordv69T5qnS5b2b11P/2Q==";

const jpegBytes = Uint8Array.from(atob(TINY_JPEG_BASE64), (char) => char.charCodeAt(0));

beforeEach(() => {
  vi.stubGlobal("createImageBitmap", async () => ({
    width: 8,
    height: 8,
    close: () => undefined
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        fillStyle: "",
        fillRect: vi.fn(),
        drawImage: vi.fn()
      }) as unknown as CanvasRenderingContext2D
  );
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
    configurable: true,
    value(callback: BlobCallback) {
      callback(new Blob([new Uint8Array(jpegBytes).buffer], { type: "image/jpeg" }));
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function pdfFile(name: string, pages: number): Promise<File> {
  const document = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) {
    document.addPage();
  }
  const bytes = await document.save();
  return new File([new Uint8Array(bytes).buffer], name, { type: "application/pdf" });
}

function prepared(file: File, pageCount: number | null, kind: PreparedUpload["kind"] = "pdf"): PreparedUpload {
  return {
    id: file.name,
    file,
    name: file.name,
    sizeBytes: file.size,
    contentType: kind === "docx"
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : kind === "image"
        ? "image/jpeg"
        : kind === "text"
          ? "text/plain"
          : "application/pdf",
    kind,
    pageCount,
    pageCountEstimated: pageCount === null
  };
}

describe("multi-file PDF merging", () => {
  it("merges several PDFs in order and reports the exact page count", async () => {
    const first = prepared(await pdfFile("first.pdf", 1), 1);
    const second = prepared(await pdfFile("second.pdf", 2), 2);

    const built = await buildMergedPdf([first, second]);
    expect(built.pageCount).toBe(3);

    const merged = await PDFDocument.load(built.bytes);
    expect(merged.getPageCount()).toBe(3);
  });

  it("merges a PDF with a normalized image into one PDF", async () => {
    const pdf = prepared(await pdfFile("doc.pdf", 2), 2);
    const imageFile = new File([new Uint8Array(jpegBytes).buffer], "photo.jpg", { type: "image/jpeg" });
    const image = prepared(imageFile, 1, "image");

    const built = await buildMergedPdf([pdf, image]);
    expect(built.pageCount).toBe(3);
  });

  it("builds a single-page PDF from an image", async () => {
    const imageFile = new File([new Uint8Array(jpegBytes).buffer], "photo.jpg", { type: "image/jpeg" });
    const built = await buildImagePdf(imageFile);
    expect(built.pageCount).toBe(1);
  });

  it("prepares server-merged parts in order with raw office and text bytes", async () => {
    const pdf = prepared(await pdfFile("doc.pdf", 1), 1);
    const imageFile = new File([new Uint8Array(jpegBytes).buffer], "photo.jpg", { type: "image/jpeg" });
    const image = prepared(imageFile, 1, "image");
    const txtFile = new File(["Hello from plain text"], "notes.txt", { type: "text/plain" });
    const txt = prepared(txtFile, null, "text");
    const xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      "<w:body><w:p><w:r><w:t>Hello from DOCX</w:t></w:r></w:p></w:body></w:document>";
    const docxBytes = zipSync({ "word/document.xml": strToU8(xml) });
    const docxFile = new File([new Uint8Array(docxBytes).buffer], "letter.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
    const docx = prepared(docxFile, null, "docx");

    const parts = await buildCombinedParts([pdf, image, txt, docx]);
    expect(parts).toHaveLength(4);
    expect(parts[0]).toMatchObject({ filename: "doc.pdf", contentType: "application/pdf" });
    expect(parts[1]).toMatchObject({ filename: "photo.pdf", contentType: "application/pdf" });
    expect(parts[2]).toMatchObject({ filename: "notes.txt", contentType: "text/plain" });
    expect(parts[3]).toMatchObject({
      filename: "letter.docx",
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
    expect(new TextDecoder().decode(parts[2]?.bytes)).toBe("Hello from plain text");
  });
});

describe("upload preparation", () => {
  it("accepts office and text documents with deferred server page counts", async () => {
    const doc = new File(["{\\rtf1 Hello}"], "note.rtf", { type: "application/rtf" });
    const preparedDoc = await prepareUpload(doc, 10);
    expect(preparedDoc.kind).toBe("rtf");
    expect(preparedDoc.pageCount).toBeNull();
    expect(preparedDoc.pageCountEstimated).toBe(true);

    const legacy = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])], "old.doc", {
      type: "application/msword"
    });
    expect((await prepareUpload(legacy, 10)).kind).toBe("legacy-doc");
  });
});
