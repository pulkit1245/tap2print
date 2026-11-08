import { describe, expect, it } from "vitest";
import {
  UPLOAD_ACCEPT,
  extensionOf,
  isLegacyDocFile,
  isMergeableKind,
  isServerConvertedKind,
  normalizeContentType,
  resolveUploadContentType,
  uploadKind
} from "../src/api/uploads";

describe("upload type helpers", () => {
  it("normalizes content types and aliases", () => {
    expect(normalizeContentType(" Application/PDF ; charset=binary")).toBe("application/pdf");
    expect(normalizeContentType("image/jpg")).toBe("image/jpeg");
    expect(normalizeContentType("text/rtf")).toBe("application/rtf");
    expect(normalizeContentType(undefined)).toBeNull();
  });

  it("detects extensions case-insensitively", () => {
    expect(extensionOf("Invoice.PDF")).toBe("pdf");
    expect(extensionOf("photo.jpeg")).toBe("jpeg");
    expect(extensionOf("no-extension")).toBe("");
  });

  it("resolves supported types from the extension before MIME", () => {
    expect(resolveUploadContentType("photo.WEBP", "application/octet-stream")).toBe("image/webp");
    expect(resolveUploadContentType("notes.txt", "")).toBe("text/plain");
    expect(resolveUploadContentType("report.docx", null)).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    expect(resolveUploadContentType("legacy.doc", "application/octet-stream")).toBe(
      "application/msword"
    );
    expect(resolveUploadContentType("letter.odt", null)).toBe(
      "application/vnd.oasis.opendocument.text"
    );
    expect(resolveUploadContentType("note.rtf", null)).toBe("application/rtf");
    expect(resolveUploadContentType("deck.pptx", null)).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    );
    expect(resolveUploadContentType("sheet.xlsx", null)).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(resolveUploadContentType("file.pdf", "application/pdf")).toBe("application/pdf");
    expect(resolveUploadContentType("archive.zip", "application/zip")).toBeNull();
  });

  it("flags legacy .doc files", () => {
    expect(isLegacyDocFile("old.doc", null)).toBe(true);
    expect(isLegacyDocFile("old.DOC", "application/octet-stream")).toBe(true);
    expect(isLegacyDocFile("new.docx", null)).toBe(false);
  });

  it("classifies kinds and mergeability", () => {
    expect(uploadKind("application/pdf")).toBe("pdf");
    expect(uploadKind("image/png")).toBe("image");
    expect(uploadKind("image/webp")).toBe("image");
    expect(uploadKind("text/plain")).toBe("text");
    expect(uploadKind("application/msword")).toBe("legacy-doc");
    expect(uploadKind("application/vnd.oasis.opendocument.text")).toBe("odt");
    expect(uploadKind("text/rtf")).toBe("rtf");
    expect(uploadKind("application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe("pptx");
    expect(uploadKind("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe("xlsx");
    expect(isMergeableKind("pdf")).toBe(true);
    expect(isMergeableKind("image")).toBe(true);
    expect(isMergeableKind("docx")).toBe(true);
    expect(isMergeableKind("legacy-doc")).toBe(true);
    expect(isMergeableKind("odt")).toBe(true);
    expect(isMergeableKind("rtf")).toBe(true);
    expect(isMergeableKind("pptx")).toBe(true);
    expect(isMergeableKind("xlsx")).toBe(true);
    expect(isMergeableKind(null)).toBe(false);
    expect(isServerConvertedKind("text")).toBe(true);
    expect(isServerConvertedKind("docx")).toBe(true);
    expect(isServerConvertedKind("legacy-doc")).toBe(true);
    expect(isServerConvertedKind("odt")).toBe(true);
    expect(isServerConvertedKind("rtf")).toBe(true);
    expect(isServerConvertedKind("pptx")).toBe(true);
    expect(isServerConvertedKind("xlsx")).toBe(true);
    expect(isServerConvertedKind("pdf")).toBe(false);
    expect(isServerConvertedKind("image")).toBe(false);
  });

  it("accepts office and text extensions in the picker", () => {
    for (const extension of [".pdf", ".docx", ".doc", ".odt", ".rtf", ".pptx", ".xlsx", ".txt"]) {
      expect(UPLOAD_ACCEPT.split(",")).toContain(extension);
    }
  });
});
