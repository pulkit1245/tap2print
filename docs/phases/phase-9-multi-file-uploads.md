# Phase 9 - Multi-file uploads, images, and office documents

> Status: Implemented / Verified
> Date: 2026-12-16

## Goal

Let a customer who scans a shop QR on the web add several files in one session, mix PDFs,
camera/gallery images, and text/office documents, and choose either one combined print job or
separate jobs with individual tracking links and one-time pickup codes. The shopkeeper pipeline
must still receive only print-ready PDFs with server-verified `pageCount`, `checksumSha256`, and
`long` paise pricing.

## Scope delivered

- Backend accepts and validates `application/pdf`, `image/jpeg`, `image/png`, `text/plain`, and
  DOCX (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
- Non-PDF uploads are converted in memory to a PDF during `POST /api/v1/public/uploads/{jobId}/complete`
  and the converted PDF replaces the raw object at the same `objectKey`. `PrintingJob.document`
  always ends with `contentType=application/pdf`, the converted size, page count, and SHA-256.
- Legacy `.doc` (`application/msword`) is rejected at initiate with a clear message. Direct
  `image/webp` is not accepted by the backend; the web client converts it to JPEG before upload.
- Web `ShopQrPage` supports multi-select, drag-and-drop, add/remove/reorder, per-item reading
  status, page counts, total pages, and estimated price.
- Combine mode merges PDFs and images in memory with `pdf-lib`; separate mode uploads one job per
  item with a distinct `Idempotency-Key`, respects `QrSession.maxUploads`, and shows a batch
  confirmation with each tracking link and pickup code.
- `TrackingPage` shows the other jobs in the same batch (stored for the browser tab only).
- English and Hindi translations added for the new flows and errors.

## Implementation detail

### Backend conversion (`DocumentConversionService`)

- Content types are normalized (`image/jpg` -> `image/jpeg`, parameters dropped) and checked
  against an explicit allowlist. Extensions are never trusted for validation.
- Magic bytes are required per type: `%PDF-`, `FF D8 FF` (JPEG), the PNG signature, and
  `PK\x03\x04` (DOCX). A declared type with the wrong magic bytes fails the job.
- PDF: PDFBox loads the document, rejects encryption, empty documents, and page-limit violations.
- JPEG/PNG: ImageIO decodes the image, rejects corrupt/oversized dimensions, and embeds it on an
  A4 portrait or landscape page (fit with margins).
- TXT: strict UTF-8 (UTF-16 BOM supported), NUL bytes rejected, control characters sanitized,
  text wrapped and paginated with Helvetica 11pt on A4.
- DOCX: the ZIP is opened with `ZipInputStream`; entry count and uncompressed bytes are capped;
  `[Content_Types].xml` and `word/document.xml` must exist. XML parsing uses a `DocumentBuilder`
  with DOCTYPE disabled, external general/parameter entities disabled, external DTD loading
  disabled, XInclude off, and entity expansion off. Only `w:t`, `w:tab`, `w:br`/`w:cr`, and `w:p`
  are read; macros and other parts are ignored.
- Conversion is in-memory and needs no external OS binary.

### Backend upload lifecycle (`PublicUploadService`)

- `initiate` validates the allowlist, declared size, and paper size before consuming a QR upload
  slot. The job records the declared content type.
- `complete` loads shop limits first, checks the stored object size, reads at most the configured
  maximum, verifies the declared size, converts when needed, and writes the converted PDF back
  with `StorageService.put`.
- Conversion failures use the existing `fail(...)` path: the raw object is deleted, the job becomes
  `UPLOAD_FAILED`, and a safe `400` message is returned. Filenames, tokens, URLs, and contents are
  never logged.
- Single-PDF uploads keep the previous behavior (no conversion; object is not rewritten).

### Web

- `web/src/lib/uploads.ts` prepares each file, estimates text/DOCX pages, converts images to JPEG
  through canvas, merges PDFs/images with `pdf-lib`, and fits image pages to A4.
- `web/src/lib/batch.ts` stores a batch in `sessionStorage` and maps each tracking token to its
  batch so `TrackingPage` can navigate between sibling jobs. Pickup codes remain tab-only.
- `ShopQrPage` never persists raw files; merged/prepared bytes stay in memory until the presigned
  PUT completes.

## Files

Backend:

- `backend/src/main/java/com/pulkit/tap2print/publicapi/DocumentConversionService.java`
- `backend/src/main/java/com/pulkit/tap2print/publicapi/PublicUploadService.java`
- `backend/src/main/java/com/pulkit/tap2print/publicapi/PublicQrService.java`
- `backend/src/main/java/com/pulkit/tap2print/publicapi/dto/PublicQrInfoResponse.java`
- `backend/src/main/java/com/pulkit/tap2print/storage/StorageService.java`
- `backend/src/main/java/com/pulkit/tap2print/storage/S3StorageService.java`
- `backend/src/test/java/com/pulkit/tap2print/publicapi/DocumentUploadTest.java`
- `backend/src/test/java/com/pulkit/tap2print/publicapi/UploadFlowTest.java`
- `backend/src/test/java/com/pulkit/tap2print/storage/InMemoryStorageService.java`

Shared:

- `packages/shared/src/api/uploads.ts`
- `packages/shared/src/api/models.ts`
- `packages/shared/src/api/index.ts`
- `packages/shared/test/uploads.test.ts`

Web:

- `web/package.json`, `web/package-lock.json` (`pdf-lib`, `fflate`)
- `web/src/lib/uploads.ts`
- `web/src/lib/pdf.ts`
- `web/src/lib/batch.ts`
- `web/src/pages/customer/ShopQrPage.tsx`
- `web/src/pages/customer/TrackingPage.tsx`
- `web/src/lib/i18n.ts`
- `web/src/styles.css`
- `web/src/test/setup.ts`
- `web/src/lib/uploads.test.ts`
- `web/src/pages/customer/ShopQrPage.test.tsx`

## Data model / indexes

No collections or indexes were added. `printing_jobs.document` uses the existing fields:

- `contentType` starts as the declared type for non-PDF uploads and is updated to
  `application/pdf` on successful completion.
- `sizeBytes`, `pageCount`, and `checksumSha256` describe the printable PDF artifact that remains
  at `objectKey`.
- `filenameSanitized` keeps the customer's sanitized display name, with a `.pdf` extension when the
  upload was converted.

## API

| Method | Path | Change |
| --- | --- | --- |
| GET | `/api/v1/public/qr/{token}` | Adds `maxUploads` and `remainingUploads`. |
| POST | `/api/v1/public/qr/{token}/uploads` | Accepts PDF, JPEG, PNG, TXT, DOCX; rejects `.doc`, webp, unknown types, and oversized files. |
| POST | `/api/v1/public/uploads/{jobId}/complete` | Converts supported non-PDF types to PDF, stores the PDF at the same key, and verifies page/price limits. |

No new endpoints were added.

## Decisions and assumptions

- Combine mode is limited to PDFs and images because DOCX conversion is server-side. TXT/DOCX
  batches use separate jobs. This is shown in the UI.
- Web images (including WEBP) are normalized to JPEG client-side; backend direct image uploads are
  JPEG/PNG only. Other clients can still upload PDFs unchanged.
- DOCX conversion preserves text only. Formatting, tables, images, headers/footers, and macros are
  intentionally not reproduced.
- TXT/DOCX page counts shown before upload are estimates; the server page count after conversion is
  authoritative.
- Text outside WinAnsi (for example Devanagari) is not renderable with the built-in Helvetica font
  and is replaced with `?`. A bundled Unicode font is future work.
- Batch metadata and pickup codes are sessionStorage-only, matching the existing one-time pickup
  code behavior.

## Tests and verification

Backend:

- `cd backend && ./mvnw clean test`: **186 tests, 0 failures, 0 errors, 0 skipped**.
- `DocumentUploadTest` (11 tests): valid JPEG/PNG/TXT/DOCX conversion, legacy `.doc` rejection,
  unsupported type rejection, spoofed PDF/DOCX magic bytes, declared size limit, post-conversion
  page limit, and single-PDF backwards compatibility.
- `UploadFlowTest` still covers the single-PDF happy path, size mismatch cleanup, wrong upload
  token, idempotent completion, and scheduling; the unsupported-type case now uses
  `application/zip`.

Shared:

- `cd packages/shared && npm run typecheck`: passed.
- `cd packages/shared && npm test`: **45 tests, 0 failures** (8 files), including 5 new upload
  helper tests.

Web:

- `cd web && npm run typecheck`: passed.
- `cd web && npm run lint`: passed.
- `cd web && npm test`: **13 tests, 0 failures** (5 files), including multi-file PDF/image merging
  and `ShopQrPage` multi-file add/reorder/remove plus separate-job batch flows.
- Playwright E2E was not re-run in this environment; the existing customer flow now also asserts
  `total-pages` and keeps the selectors (`#pdf-input`, `#copies`, `price-total`,
  "Upload and continue", `/track/...`) compatible.

## Follow-ups

- Add a bundled Unicode font for non-WinAnsi TXT/DOCX text.
- Optional rich DOCX rendering (tables/images) if product requires it.
- Persist batch grouping server-side so it survives tabs/devices.
- Consider accepting direct WEBP uploads with a pure-Java decoder.
- Re-run the Playwright customer flow against a live backend/Mongo/MinIO stack.
