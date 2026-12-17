/// <reference types="jest" />
import {
  UPLOAD_ACCEPT,
  isMergeableKind,
  isServerConvertedKind,
  resolveUploadContentType,
  uploadKind
} from "@tap2print/shared";
import {
  buildCreateUploadBody,
  knownPageTotals,
  partFileMeta,
  stripExtension
} from "@/lib/uploadRequest";

const options = {
  copies: 1,
  color: "BW" as const,
  paperSize: "A4",
  duplex: false
};

describe("mobile upload request helpers", () => {
  it("strips extensions and maps image parts to JPEG files", () => {
    expect(stripExtension("photo.png")).toBe("photo");
    expect(stripExtension("no-extension")).toBe("no-extension");
    expect(
      partFileMeta({ kind: "image", label: "holiday.png", contentType: "image/png" })
    ).toEqual({ filename: "holiday.jpg", contentType: "image/jpeg" });
  });

  it("keeps office and text parts as their original filename and type", () => {
    expect(
      partFileMeta({
        kind: "docx",
        label: "report.docx",
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      })
    ).toEqual({
      filename: "report.docx",
      contentType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
  });

  it("uses the plain upload contract for a single part", () => {
    const body = buildCreateUploadBody({
      parts: [{ filename: "notes.pdf", contentType: "application/pdf", sizeBytes: 120 }],
      options,
      customerLabel: "Asha"
    });
    expect(body).toEqual({
      filename: "notes.pdf",
      contentType: "application/pdf",
      sizeBytes: 120,
      options,
      customerLabel: "Asha"
    });
    expect(body.parts).toBeUndefined();
  });

  it("sends ordered parts and sums total size for multiple files", () => {
    const body = buildCreateUploadBody({
      parts: [
        { filename: "first.pdf", contentType: "application/pdf", sizeBytes: 100 },
        {
          filename: "second.docx",
          contentType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: 50
        }
      ],
      options,
      scheduledFor: "2026-12-20T10:00:00Z",
      timestamp: 42
    });
    expect(body.filename).toBe("tap2print-42.pdf");
    expect(body.contentType).toBe("application/pdf");
    expect(body.sizeBytes).toBe(150);
    expect(body.scheduledFor).toBe("2026-12-20T10:00:00Z");
    expect(body.parts).toEqual([
      { filename: "first.pdf", contentType: "application/pdf", sizeBytes: 100 },
      {
        filename: "second.docx",
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: 50
      }
    ]);
  });

  it("requires at least one part", () => {
    expect(() => buildCreateUploadBody({ parts: [], options })).toThrow(
      /at least one file/i
    );
  });

  it("totals known pages and flags pending conversions", () => {
    expect(
      knownPageTotals([{ pageCount: 2 }, { pageCount: 3 }])
    ).toEqual({ totalPages: 5, unknownPages: false });
    expect(knownPageTotals([{ pageCount: 2 }, { pageCount: null }])).toEqual({
      totalPages: 2,
      unknownPages: true
    });
  });

  it("accepts office and text documents in the shared upload contract", () => {
    expect(UPLOAD_ACCEPT).toContain(".docx");
    expect(UPLOAD_ACCEPT).toContain(".odt");
    expect(resolveUploadContentType("letter.docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    expect(resolveUploadContentType("notes.txt", null)).toBe("text/plain");
    expect(uploadKind("application/pdf")).toBe("pdf");
    expect(isServerConvertedKind("docx")).toBe(true);
    expect(isServerConvertedKind("pdf")).toBe(false);
    expect(isMergeableKind("docx")).toBe(true);
  });
});
