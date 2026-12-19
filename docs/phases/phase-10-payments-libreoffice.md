# Phase 10 - Cash/UPI payments and server-side LibreOffice conversion

> Status: Implemented / Verified
> Date: 2026-12-19

## Goal

Let customers pay for a print job by cash at the counter or by UPI after previewing the exact
amount, let shopkeepers confirm or reset payment on the Queue, Printed, and Receipts screens, and
replace the client-side `.docx` plain-text extraction/server-incompatible merging with faithful
server-side LibreOffice headless conversion and server-side multi-file PDF merging.

## Scope delivered

- Shop settings: `upiId` (validated VPA), `upiPayeeName` (defaults to shop name), `acceptsCash`,
  and `acceptsUpi`. Public QR/tracking expose only safe fields (`upiEnabled`, `cashEnabled`,
  `upiId` only when enabled, `upiPayeeName`).
- Job/receipt payment fields: `paymentMethod` (`CASH` | `UPI` | null), `paymentStatus` (`UNPAID` |
  `PENDING_VERIFICATION` | `PAID`), `amountDueMinor`, `paymentReference`, `paidAt`. Receipts
  snapshot them at creation and overlay live job payment state on response.
- Public payment endpoints under `/api/v1/public/track/{trackingToken}/payment/`: select method,
  request a server-built `upi://pay` deep link with authoritative amount, and submit "I have paid"
  with an optional UTR/reference -> `PENDING_VERIFICATION`.
- Shopkeeper payment endpoints: `POST /api/v1/printing-jobs/{id}/payment/mark-paid` (`CASH`/`UPI`,
  optional reference) and `POST .../payment/reset`. Each emits a `PAYMENT_UPDATED` shop event and an
  audit event (`PAYMENT_METHOD`, `PAYMENT_SUBMITTED`, `PAYMENT_MARK_PAID`, `PAYMENT_RESET`) whose
  metadata never stores UTRs/references.
- Web and mobile customer tracking: Pay section with exact amount, Pay by cash, Pay by UPI
  (desktop web shows a scannable QR + Copy UPI ID; mobile opens the `upi://pay` link via the OS app
  chooser + Copy UPI ID), "I have paid" modal with optional UTR/last 4 digits, pending and paid
  states.
- Web and mobile shopkeeper Queue/Printed/Receipts: payment badges (`Unpaid`, `Pending check`,
  `Paid`) and one-tap Mark Paid (Cash/UPI) / Reset. Settings screens edit the new payment fields.
  Receipt QR is hidden once the job is `PAID`.
- Server-side conversion: `.docx`, `.doc`, `.odt`, `.rtf`, `.txt`, `.pptx`, `.xlsx` are uploaded
  raw and converted to PDF by `LibreOfficeConverter`; JPEG/PNG images are normalized to one-page
  PDFs; PDFs are validated. Isolated temp directory and unique
  `-env:UserInstallation=file:///tmp/lo-<uuid>` per job, flags `--norestore --nologo --nodefault
  --nofirststartwizard`, strict ~30s timeout with hard process kill, output-size cap, guaranteed
  cleanup in `finally`, and no logging of contents or filenames.
- Combined multi-file uploads: `POST /api/v1/public/qr/{token}/uploads` accepts ordered `parts[]`
  (max 20) and returns one presigned URL per part; `complete` converts each part, merges PDFs in
  user order with PDFBox into one PDF at the job's `objectKey`, deletes raw part objects, unsets
  `uploadParts`, and applies one page count, price, and pickup code. Web and mobile keep
  reorder/remove/per-file upload status UX and show pending conversion page counts where needed.
- `packages/shared` upload helpers (`UPLOAD_ACCEPT`, `resolveUploadContentType`, `uploadKind`,
  `isMergeableKind`, `isServerConvertedKind`) aligned across web and mobile.
- Deployment: `backend/Dockerfile` (LibreOffice + `fonts-noto-core` + `fonts-noto-devanagari`) and
  an optional `backend` compose service (`profiles: ["app"]`) with `minio-init` bucket creation.

## Implementation detail

### Payments (`payments/PaymentService`)

- Amounts are always computed server-side by `PricingService` for the job/receipt; clients never
  supply `am`, `pa`, or `pn`. `UpiPaymentUri` builds `upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...`
  with URL-encoded values and a short note `Order <first 8 job id chars>`.
- Public mutations are allowed for `QUEUED`, `SCHEDULED`, `PRINTING`, `PRINTED`, `PRINT_FAILED`;
  otherwise `409`. Disabled methods return `400`. Selecting `CASH` clears a pending UPI state and
  reference; selecting/submitting when already `PAID` is a no-op.
- Shopkeeper mark-paid sets `paymentStatus=PAID`, `paidAt=now`, recomputes `amountDueMinor`, and
  overwrites `paymentReference` with the trimmed request value (clients resend the existing
  reference when confirming a pending UPI job with no new reference). Reset clears method,
  reference, and `paidAt`.
- All changes use atomic MongoDB conditional updates that increment `version`.

### Conversion and merge (`publicapi/LibreOfficeConverter`, `DocumentConversionService`)

- `LibreOfficeConverter` runs the configured binary (`app.conversion.libreoffice-path`) per file in
  a fresh temp work dir and fresh user profile dir, then converts to PDF with the fixed flags.
  Timeout (`app.conversion.timeout-seconds`, default 30) kills the process forcibly; the output is
  checked against `app.conversion.max-output-bytes`. Temp dirs are always deleted in `finally`.
- `DocumentConversionService` validates magic bytes / ZIP structure before conversion and maps
  corrupt, password-protected, timed-out, or over-limit files to a safe `400` message. When
  LibreOffice is unavailable, `.txt` and `.docx` fall back to the in-memory text-only PDF renderer;
  `.doc`, `.odt`, `.rtf`, `.pptx`, and `.xlsx` fail with a safe `400` ("Document conversion is
  temporarily unavailable for this file type").
- `PublicUploadService.complete` converts every uploaded part, merges the resulting PDFs in order
  with PDFBox `PDFMergerUtility`, stores the merged PDF at the job's single `objectKey`, deletes
  the part objects, and computes the exact page count against `maxPagesPerJob`.

### Clients

- Web `PaymentSection`, `PaymentActions`, `PaymentBadge`; mobile `PaymentSection`,
  `PaymentActions`, `PaymentBadge`. UPI QR on web uses `qrcode.react`; mobile uses `expo-linking`
  to open the UPI app and the clipboard for Copy UPI ID.
- Upload screens (`web/src/pages/customer/ShopQrPage.tsx`, `mobile/app/s/[token].tsx`) use
  `parts[]` for combined uploads and keep single-file presigned upload for a single PDF/image.

## Files

Backend:

- `backend/src/main/java/com/pulkit/tap2print/payments/*` (service, enums, DTOs, `UpiPaymentUri`)
- `backend/src/main/java/com/pulkit/tap2print/publicapi/LibreOfficeConverter.java`
- `backend/src/main/java/com/pulkit/tap2print/publicapi/DocumentConversionService.java`
- `backend/src/main/java/com/pulkit/tap2print/publicapi/PublicUploadService.java`
- `backend/src/main/java/com/pulkit/tap2print/publicapi/PublicController.java`
- `backend/src/main/java/com/pulkit/tap2print/printing/{PrintingJob,JobUploadPart,PrintingJobController,PrintingJobMapper,PrintingIndexInitializer}.java`
- `backend/src/main/java/com/pulkit/tap2print/shops/{ShopSettings,ShopService}.java` and settings DTOs
- `backend/src/main/java/com/pulkit/tap2print/receipts/{Receipt,ReceiptService}.java` and `ReceiptResponse`
- `backend/src/main/resources/application.yml` (`app.conversion.*`)
- `backend/src/test/java/com/pulkit/tap2print/publicapi/{PaymentFlowTest,LibreOfficeConversionTest,DocumentUploadTest,UploadFlowTest}.java`
- `backend/Dockerfile`, `backend/.dockerignore`

Shared:

- `packages/shared/src/api/{uploads,models,client,schema}.ts`
- `packages/shared/openapi/tap2print.openapi.json`
- `packages/shared/test/uploads.test.ts`

Web:

- `web/src/components/PaymentBadge.tsx`
- `web/src/shop/PaymentActions.tsx`, `web/src/shop/JobCard.tsx`
- `web/src/pages/customer/{PaymentSection.tsx,PaymentSection.test.tsx,ShopQrPage.tsx,ShopQrPage.test.tsx,TrackingPage.tsx}`
- `web/src/pages/shop/{ReceiptsPage.tsx,SettingsPage.tsx}`
- `web/src/lib/{uploads.ts,uploads.test.ts,i18n.ts}`, `web/src/styles.css`, `web/package.json`

Mobile:

- `mobile/src/components/{PaymentSection,PaymentActions,PaymentBadge,JobCard}.tsx`
- `mobile/src/lib/{upload.ts,uploadRequest.ts,pdfBuilder.ts}`
- `mobile/app/s/[token].tsx`, `mobile/app/track/[trackingToken].tsx`
- `mobile/app/shop/[shopId]/{receipts,settings}.tsx`
- `mobile/__tests__/{paymentSection.test.tsx,uploadRequest.test.ts,claimFlow.test.ts}`

Infra/docs:

- `infra/docker-compose.yml` (`minio-init`, optional `backend` service)
- `README.md`, `docs/02-database.md`, `docs/03-api-reference.md`, `docs/04-security.md`,
  `docs/05-testing.md`, `docs/06-bugs-and-decisions.md` (ADR-022..024), `docs/07-roadmap.md`,
  `docs/08-mobile-android.md`, `docs/01-architecture.md`, `docs/CHANGELOG.md`

## Data model / indexes

- `shops.settings`: `upiId` (VPA validated), `upiPayeeName`, `acceptsCash` (default `true`),
  `acceptsUpi` (default `true`).
- `printing_jobs`: `paymentMethod`, `paymentStatus`, `amountDueMinor`, `paymentReference`,
  `paidAt`, `uploadParts[]` (cleared after conversion/merge). New index
  `printing_jobs_shop_payment_created` on `{shopId, paymentStatus, createdAt}`.
- `receipts`: snapshot of `paymentMethod`, `paymentStatus`, `amountDueMinor`, `paymentReference`,
  `paidAt`, overlaid with live job state when serialized.
- `shop_events.type` adds `PAYMENT_UPDATED`; `audit_events.eventType` adds payment audit types.

## API

| Method | Path | Change |
| --- | --- | --- |
| GET | `/api/v1/public/qr/{token}` | Adds `upiEnabled`, `cashEnabled`, `upiId`, `upiPayeeName`. |
| POST | `/api/v1/public/qr/{token}/uploads` | Accepts optional ordered `parts[]` (1..20); returns per-part presigned URLs in `uploads[]`. |
| POST | `/api/v1/public/uploads/{jobId}/complete` | Converts office/text/image parts, merges multiple parts into one PDF, one page count/price/pickup code. |
| GET | `/api/v1/public/track/{trackingToken}` | Adds payment state and safe UPI capability fields. |
| POST | `/api/v1/public/track/{trackingToken}/payment/method` | Select `CASH` or `UPI`. |
| POST | `/api/v1/public/track/{trackingToken}/payment/upi-intent` | Server-built `upi://pay` deep link. |
| POST | `/api/v1/public/track/{trackingToken}/payment/submitted` | "I have paid" -> `PENDING_VERIFICATION`, optional reference. |
| POST | `/api/v1/printing-jobs/{id}/payment/mark-paid` | Shop member marks `PAID` (`CASH`/`UPI`, optional reference). |
| POST | `/api/v1/printing-jobs/{id}/payment/reset` | Shop member resets to `UNPAID`. |

Shop settings (`PATCH /api/v1/shops/{id}/settings`) accepts `upiId`, `upiPayeeName`,
`acceptsCash`, `acceptsUpi`.

## Decisions and assumptions

See ADR-022, ADR-023, and ADR-024 in `docs/06-bugs-and-decisions.md`.

- UPI confirmation is manual by the shopkeeper; no bank webhook or automated verification exists.
- TXT and DOCX fall back to text-only PDF rendering if LibreOffice is absent so basic uploads keep
  working; richer office formats fail with a safe `400` until LibreOffice is installed.
- Clients normalize WEBP to JPEG before upload; the backend accepts WEBP as a supported type for
  other clients.

## Tests and verification

Backend:

- `cd backend && ./mvnw test`: **195 tests, 0 failures, 0 errors, 2 skipped**.
  - `PaymentFlowTest` (4): cash/UPI selection, server UPI intent, "I have paid" + receipt live
    overlay, shopkeeper mark-paid/reset, disabled methods and VPA validation, non-member `403`.
  - `LibreOfficeConversionTest` (5, 2 skipped because `soffice` is absent on the host): combined
    PDF+image merge, office+PDF conversion/merge, DOCX single upload exact page count, corrupt RTF
    graceful failure, valid RTF without LibreOffice graceful failure.
  - `DocumentUploadTest` (11), `UploadFlowTest` (6), `PdfValidationTest` (3),
    `PublicTrackingTest` (3) remain green.

Shared:

- `cd packages/shared && npm run typecheck && npm test`: **46 tests, 0 failures** (8 files).

Web:

- `cd web && npm run typecheck`: passed.
- `cd web && npm test`: **19 tests, 0 failures** (6 files), including `PaymentSection.test.tsx`
  (4) and `ShopQrPage.test.tsx` (3, including server-merged PDF + office parts).
- `cd web && npm run build`: succeeded (Vite production build; chunk-size warning only).

Mobile:

- `cd mobile && npm run typecheck`: passed.
- `cd mobile && npm test`: **22 tests, 0 failures** (5 files), including
  `paymentSection.test.tsx` (4) and `uploadRequest.test.ts` (7).

## Follow-ups

- Run the LibreOffice-dependent conversion tests on a host/CI image with `soffice` installed (the
  Docker image provides it).
- Add automated UPI settlement verification/webhooks if the product later integrates a PSP.
- Add dedicated web/mobile component tests for shopkeeper `PaymentActions`, settings validation,
  and mobile receipts/settings screens.
- Re-run Playwright/mobile E2E flows against a live backend + Mongo + MinIO + LibreOffice stack.
