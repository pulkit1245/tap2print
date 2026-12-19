# Changelog

All notable changes to Tap2Print are recorded here. Newest first. Each entry states what changed,
where, and how it was verified. Only verified work is listed as completed.

Format: `## [Phase N] — YYYY-MM-DD — Title`

---

## [Phase 10] — 2026-12-19 — Cash/UPI payments and server-side LibreOffice conversion

### Added

- `payments` package: `PaymentService`, `PaymentMethod`, `PaymentStatus`, `UpiPaymentUri`, and
  request/response DTOs. Server-authoritative amounts via `PricingService`; UPI links built
  server-side (`pa`, `pn`, `am`, `cu=INR`, short `tn`).
- Shop settings `upiId` (VPAs validated), `upiPayeeName`, `acceptsCash`, `acceptsUpi`; public
  QR/tracking expose only safe `upiEnabled`, `cashEnabled`, `upiId`, `upiPayeeName`.
- Job/receipt payment fields `paymentMethod`, `paymentStatus`, `amountDueMinor`,
  `paymentReference`, `paidAt`; receipts snapshot them and overlay live job state. New index
  `printing_jobs_shop_payment_created`.
- Public payment endpoints: `POST .../track/{trackingToken}/payment/method`, `.../payment/upi-intent`,
  `.../payment/submitted` (optional reference -> `PENDING_VERIFICATION`).
- Shopkeeper payment endpoints: `POST /api/v1/printing-jobs/{id}/payment/mark-paid` and
  `.../payment/reset`; `PAYMENT_UPDATED` shop event; audit types `PAYMENT_METHOD`,
  `PAYMENT_SUBMITTED`, `PAYMENT_MARK_PAID`, `PAYMENT_RESET` without UTR/reference metadata.
- `LibreOfficeConverter` and rewritten `DocumentConversionService`: server-side conversion of
  DOCX, DOC, ODT, RTF, TXT, PPTX, XLSX with isolated temp dirs, unique `-env:UserInstallation`,
  `--norestore --nologo --nodefault --nofirststartwizard`, strict timeout with hard kill, size cap,
  guaranteed cleanup, and safe errors for corrupt/password-protected/unavailable cases.
- Combined multi-file uploads: `parts[]` on `POST /public/qr/{token}/uploads` (max 20) returning
  per-part presigned URLs in `uploads[]`; `complete` converts each part, merges PDFs in order into
  one PDF, deletes raw parts, and unsets `uploadParts` with one page count/price/pickup code.
- Shared upload helpers (`UPLOAD_ACCEPT`, `resolveUploadContentType`, `uploadKind`,
  `isMergeableKind`, `isServerConvertedKind`) and regenerated OpenAPI spec/schema.
- Web customer `PaymentSection` (desktop QR via `qrcode.react`, mobile UPI link, Copy UPI ID, UTR
  modal, pending/paid states) and shopkeeper `PaymentBadge`/`PaymentActions` on Queue, Printed,
  Receipts, plus Settings payment fields and server-parts upload flow.
- Mobile customer `PaymentSection` (open UPI app via `expo-linking`, Copy UPI ID, UTR modal) and
  shopkeeper payment badges/actions on Queue, Printed, Receipts, Settings payment fields, and
  server-parts upload screen with per-item status, reorder/remove, and pending-conversion pages.
- Deployment: `backend/Dockerfile` with LibreOffice (`libreoffice-writer`, `libreoffice-calc`,
  `libreoffice-impress`) and Noto fonts (`fonts-noto-core`, `fonts-noto-devanagari`),
  `backend/.dockerignore`, MinIO bucket `minio-init`, and optional compose `backend` service
  (`profiles: ["app"]`).
- Docs: updated README, API reference, database schema, security, testing, architecture, roadmap,
  mobile docs, ADR-022..024, and added `docs/phases/phase-10-payments-libreoffice.md`.

### Changed

- `.docx` is no longer extracted as plain text on the client; all office/text files are uploaded
  raw and converted by LibreOffice. TXT/DOCX retain a text-only fallback only when LibreOffice is
  unavailable; DOC/ODT/RTF/PPTX/XLSX return a safe `400` in that case.
- Multi-file combined uploads are merged server-side into one PDF job; web/mobile no longer require
  client-side PDF merging for combined jobs (image normalization remains client-side).
- `PaymentActions` resends the existing `paymentReference` when marking a pending UPI job paid so
  server-side overwrite semantics keep the reference unless the shopkeeper changes it.

### Tests

- Backend: `PaymentFlowTest` (4), `LibreOfficeConversionTest` (5; 2 skipped without `soffice`),
  `DocumentUploadTest` (11), `UploadFlowTest` (6), `PdfValidationTest` (3), `PublicTrackingTest`
  (3).
- Shared: `test/uploads.test.ts` updated (46 total tests pass).
- Web: new `PaymentSection.test.tsx` (4); `uploads.test.ts` (5) and `ShopQrPage.test.tsx` (3)
  updated for server-parts upload (19 total tests pass).
- Mobile: new `paymentSection.test.tsx` (4) and `uploadRequest.test.ts` (7); `claimFlow.test.ts`
  fixtures updated (22 total tests pass).

### Verified

- `cd backend && ./mvnw test`: **195 tests, 0 failures, 0 errors, 2 skipped** (`soffice` absent on
  host).
- `cd packages/shared && npm run typecheck && npm test`: typecheck passed; **46 tests, 0 failures**.
- `cd web && npm run typecheck && npm test && npm run build`: typecheck passed; **19 tests,
  0 failures**; production build succeeded.
- `cd mobile && npm run typecheck && npm test`: typecheck passed; **22 tests, 0 failures**.
- LibreOffice-dependent conversion tests were not executed on the host (2 skipped); the Docker
  image installs LibreOffice and Noto fonts so they run there.

---

## [Phase 9] — 2026-12-16 — Multi-file uploads, images, and office documents

### Added

- `DocumentConversionService` (backend): safe allowlist plus magic-byte validation for PDF,
  JPEG, PNG, TXT, and DOCX; in-memory PDF conversion with no external OS binary. DOCX parsing
  disables DOCTYPE/external entities, caps ZIP entries/uncompressed bytes, and ignores macros.
- `PublicUploadService` now converts non-PDF uploads during `complete`, overwrites the object at
  the same `objectKey` with the converted PDF via `StorageService.put`, and records the PDF
  `pageCount`, `checksumSha256`, and `sizeBytes`. Conversion failures delete the raw object and
  mark the job `UPLOAD_FAILED`.
- `PublicQrInfoResponse` exposes `maxUploads` and `remainingUploads`.
- Web `ShopQrPage` multi-file picker, drag-and-drop, add/remove/reorder, per-item status, total
  pages, and price estimate. Combine mode merges PDFs/images in memory with `pdf-lib`; separate
  mode uploads one job per item with distinct `Idempotency-Key`s and a batch confirmation with
  tracking links and pickup codes.
- `TrackingPage` batch navigation using tab-only `sessionStorage` (`web/src/lib/batch.ts`).
- `packages/shared/src/api/uploads.ts` upload-type helpers and `web/src/lib/uploads.ts` image
  normalization/merging helpers.
- English and Hindi copy for the new upload, batch, and error states.
- Tests: `DocumentUploadTest` (11), shared `uploads.test.ts` (5), web `uploads.test.ts` and
  `ShopQrPage.test.tsx` (multi-file flows).

### Changed

- `UploadFlowTest.nonPdfContentTypeIsRejected` became `unsupportedContentTypeIsRejected` and uses
  `application/zip`, because `text/plain` is now a supported upload type.
- Legacy `.doc` and unsupported direct types are rejected at initiate with safe `400` messages.
- Single-PDF uploads keep the previous behavior and object bytes unchanged.

### Verified

- `cd backend && ./mvnw clean test`: **186 tests, 0 failures, 0 errors, 0 skipped**.
- `cd packages/shared && npm run typecheck && npm test`: typecheck passed; **45 tests, 0 failures**.
- `cd web && npm run typecheck && npm run lint && npm test`: all passed; **13 tests, 0 failures**.

---

## [Phase 8] — 2026-12-16 — 24h retention, audit trail, realtime events

### Added

- `retention` package: `CleanupTask` (`cleanup_tasks`), deterministic per-job ids, a scheduled
  sweep that enqueues expired jobs and uploads stuck over one hour, two-minute `findAndModify`
  claim locks, object deletion, `document.deletedAt`, job `EXPIRED` / `UPLOAD_FAILED`, exponential
  backoff, ten-attempt cap, and ERROR logging on permanent failure.
- Deletion proof: `documentDeletedAt` in `PrintingJobResponse` and `ReceiptResponse`, always read
  from the job at response time so receipts stay immutable.
- `audit` package: `audit_events` with safe metadata only; records claim, complete, fail, reprint,
  delete-now, device revoke, and QR creation.
- `events` package: `shop_events` with per-shop `seq` from `shop_event_counters`, 48h TTL, unique
  `{shopId,seq}`, transactional writes, after-commit broadcast, `EventBroadcaster` interface with
  an in-memory implementation, REST replay (`GET /shops/{id}/events?since=`), and JWT SSE
  (`GET /shops/{id}/events/stream`, `Last-Event-ID`, 25s heartbeat, emitter cleanup).
- `JobCreationTxService` so job creation and its creation events share one transaction.
- Tests: `RetentionTest`, `CleanupConcurrencyTest`, `EventStreamTest`, `MinioRetentionFlowTest`.
- Root `README.md` with the public and authenticated API summary.

### Verified

- `cd backend && ./mvnw clean test`: **175 tests, 0 failures, 0 errors, 0 skipped**.
- `MinioRetentionFlowTest`: create QR -> public upload -> queue -> presigned download -> expiry ->
  MinIO object gone (404).

---

## [Phase 7] — 2026-12-16 — Private storage, QR sessions, anonymous uploads

### Added

- `storage` package: `StorageService`, `S3StorageService` (AWS SDK v2, presigned URLs,
  optional endpoint/path-style for MinIO), `StorageProperties`, `StorageConfig`, and test-only
  `InMemoryStorageService`. Object keys are `shops/{shopId}/jobs/{jobId}/{uuid}.bin`.
- `qrsessions` package: `QrSession` (`qr_sessions`), SHA-256 token hashes, unique token index, TTL
  expiry index, atomic upload-count consumption, create/revoke endpoints.
- `publicapi` package: anonymous QR info, upload initiation/completion, tracking, and delete-now
  endpoints under `/api/v1/public/**`, with PDF size/header/PDFBox validation.
- Deterministic per-job tracking tokens and pickup codes (only hashes stored) so complete is
  idempotent.
- `ratelimit` package: Bucket4j in-memory limiter behind `PublicRateLimiter`, per-IP and per-token,
  returning `429` with `Retry-After`.
- Device `POST /api/v1/printing-jobs/{id}/download-authorization` with 410 enforcement.
- MinIO service in `infra/docker-compose.yml`; `S3StorageMinioTest` Testcontainers test.
- Tests: `QrSessionTest`, `UploadFlowTest`, `PdfValidationTest`, `PublicTrackingTest`,
  `DownloadAuthorizationTest`, `RateLimitTest`, `ShopIsolationTest`, `S3StorageMinioTest`.

### Verified

- `cd backend && ./mvnw clean test`: **166 tests, 0 failures, 0 errors, 0 skipped**.

---

## [Phase 6] — 2026-12-15 — Printing business core (jobs, claims, attempts, receipts)

### Added

- `printing` feature package: `PrintingJob` document (`printing_jobs` collection), `JobStatus`
  state machine, `JobStateService`, `JobService`, `ClaimService`/`ClaimTxService`, pickup-code
  service, schedulers, index initializer, `PrintingJobController`, and DTOs.
- `attempts` feature package: `PrintAttempt` document (`print_attempts` collection), `AttemptType`,
  `AttemptStatus`, `FailureReason`, `AttemptTxService`, `PrintAttemptService`,
  `PrintAttemptController`, and DTOs.
- `receipts` feature package: `Receipt` document (`receipts` collection), `ReceiptType`,
  `ReceiptNumberService` with `receipt_counters`, `PricingService`, `ReceiptService`,
  `ReceiptController`, and DTOs.
- Shared infrastructure: `MongoTransactionConfig`, `OpenApiConfig` (bearer scheme, `dev` profile
  only), `RetryExecutor`, `RetryableOperationException`, `application-dev.yml`.
- Endpoints for walk-in job creation/listing/read/cancel/requeue/claim/verify-pickup/reprints,
  attempt complete/fail/extend-lease, and receipt read/list.
- Indexes: job queue/idempotency/expiry/schedule/lease indexes, attempt active-job and idempotency
  unique partial indexes, receipt number/attempt unique indexes, and issued-at indexes.
- Tests: `JobStateMachineTest`, `ClaimConcurrencyTest`, `CompleteIdempotencyTest`, `ReprintTest`,
  `FailRequeueTest`, `LeaseExpiryTest`, `ReceiptNumberTest`, `PricingTest`, `PickupCodeTest`,
  `IdempotentJobCreationTest`; extended `ShopAuthorizationTest` to every printing endpoint.

### Behavior

- Job status changes only through `JobStateService.transition` (conditional `findAndModify`).
- Claim is one atomic race; the winner gets a 5-minute lease and an `ORIGINAL` attempt.
- Completion is idempotent, creates one permanent receipt, and clears the claim.
- Failures can requeue original jobs; reprints never move the job out of `PRINTED`.
- Receipt numbers are per-shop and allocated atomically; totals use page count/range, copies,
  BW/color rate, and the duplex discount in long paise.
- Pickup codes are 6-digit `SecureRandom` values stored as HMAC-SHA256; five failures lock pickup
  for 15 minutes.
- Lease reconciler and scheduled-job promoter run every 30 seconds and are multi-instance safe.

### Verified

- `cd backend && ./mvnw test`: **141 tests, 0 failures, 0 errors, 0 skipped**.

---

## [Phase 5] — 2026-12-15 — Complete project documentation

### Added

- `docs/` documentation set: overview, architecture, database, API, security, testing, bugs and
  decisions, roadmap, changelog, phase documents, and local development guide.
- `AGENTS.md` at the repository root with entry points and mandatory documentation-maintenance rules.

### Verified

- Documentation was produced from a full audit of the source tree and `./mvnw test` (25 tests green).

---

## [Phase 4] — 2026-12-15 — Devices

### Added

- `devices` feature package: `Device` document (`devices` collection), `Platform` enum
  (`WINDOWS/ANDROID/IOS/WEB`), `DeviceRepository`, `DeviceAccessService`, `DeviceService`,
  `DeviceController`, and DTOs `RegisterDeviceRequest` / `DeviceResponse`.
- Index on `devices.shopId`.
- Endpoints:
  - `POST /api/v1/shops/{id}/devices` (active member)
  - `GET /api/v1/shops/{id}/devices` (active member, paginated)
  - `POST /api/v1/devices/{id}/heartbeat` (device owner + active member)
  - `DELETE /api/v1/shops/{id}/devices/{deviceId}` (OWNER, soft revoke)
- `DeviceAccessService.requireUsable(deviceId, userId, shopId)` returns 403 for missing, revoked,
  wrong-owner, or wrong-shop devices.
- `DeviceIntegrationTest` with 5 tests.

### Behavior

- Registration sets device owner to the caller, `createdAt` and `lastSeenAt` to now.
- Revocation sets `revokedAt` once (idempotent).
- Heartbeat updates `lastSeenAt` and re-checks usability and shop membership.

### Verified

- `./mvnw test` green, including revoked-device and cross-shop rejection.

---

## [Phase 3] — 2026-12-15 — Shops

### Added

- `shops` feature package: `Shop` document (`shops` collection), embedded `ShopSettings` and
  `ShopMember`, enums `ShopMemberRole`, `MemberStatus`, `SubscriptionStatus`, `ShopRepository`,
  `ShopAccessService`, `ShopService`, `ShopController`, and DTOs.
- Index on `members.userId`.
- Default settings: A4 only, 200 paise BW, 1000 paise color, 0% duplex discount, 25 MB max file
  (hard cap 50), 200 pages/job, null UPI id, delete local after print true.
- Endpoints for create, list mine, read, settings update, add member, remove member.
- `ShopAuthorizationTest` with 6 tests.

### Behavior

- Shop creation restricted to global `SHOPKEEPER`; creator becomes `OWNER`; status `TRIAL`.
- `requireMember`/`requireOwner` return identical 403 for missing shops and non-members.
- Settings updates are partial, range-validated, and OWNER-only.
- Staff addition requires an existing active `SHOPKEEPER`; removed members are reactivated as STAFF.
- Last active owner cannot be removed (400).

### Verified

- `./mvnw test` green, including customer-403, non-member-403, STAFF-403, last-owner-400, and
  validation-400.

---

## [Phase 2] — 2026-12-15 — Refresh tokens and CORS

### Added

- `refresh_tokens` collection and indexes: unique `tokenHash`, `familyId`, `userId`, TTL on
  `expiresAt`.
- `RefreshToken`, `RefreshTokenRepository`, `RefreshTokenService` with rotation, family revocation,
  and SHA-256 hashing of 256-bit random tokens.
- `POST /api/v1/auth/refresh` and `POST /api/v1/auth/logout` (both public).
- `refreshToken` field in `AuthResponse`; register/login now issue refresh tokens.
- Access token lifetime changed to 15 minutes; refresh lifetime 30 days; configurable via
  `app.jwt.access-token-minutes` and `app.jwt.refresh-token-days`.
- CORS configuration driven by `app.cors.allowed-origins` (`CORS_ALLOWED_ORIGINS`), with methods and
  headers per spec and a prod wildcard guard.
- `RefreshTokenIntegrationTest` with 5 tests.

### Behavior

- Reusing a revoked token revokes the whole family and returns 401.
- Logout revokes the family and is idempotent (204).
- Expired tokens are rejected by the service even before TTL cleanup.

### Verified

- `./mvnw test` green, including rotation, reuse-revokes-family, expiry, and logout.

---

## [Phase 1] — 2026-12-15 — Foundation audit and fixes (Task 0)

### Changed

- `User`: removed duplicate `userStatus`; kept `status`; email remains unique and is lowercased on
  register/login.
- `JwtService`: validates the secret is at least 32 bytes (startup failure otherwise); access token
  lifetime 15 minutes; parses using the injected clock.
- `SecurityConfig`: stateless, CSRF off, only `/api/v1/auth/**` and `/actuator/health` public,
  401/403 as `ApiError` JSON, and duplicate JwtAuthFilter registration disabled.
- `application.yml`: corrected the Boot 4 MongoDB connection key to `spring.mongodb.uri` and set
  token lifetimes.
- `GlobalExceptionHandler`: added 400 handling for malformed bodies, method validation, and argument
  type mismatches.
- `Tap2printApplicationTests` now extends `MongoTestBase`.

### Added

- `MongoTestBase`: static `mongo:7` replica-set container, `@DynamicPropertySource` for
  `spring.mongodb.uri`, per-test document cleanup, and auth helpers.
- `MutableClock`, `TestClockConfig`.
- `AuthIntegrationTest` with 8 tests.
- `.mvn/wrapper/maven-wrapper.properties` (restored the broken Maven wrapper).

### Fixed

- Boot 4 ignored the MongoDB URI because it had moved to `spring.mongodb.*` (BUG-003).
- JWT expiry could not be tested against a controlled clock (BUG-006).
- Double filter registration risk (BUG-005).

### Verified

- `./mvnw test` green.

---

## [Phase 0] — Initial baseline (pre-documentation)

### Added (initial commit `73857d8` "Initial setup")

- Spring Boot 4.1.1 Maven project targeting Java 21.
- Spring MVC, Spring Security, Spring Data MongoDB, validation, Actuator, DevTools, Lombok, jjwt.
- `common`: `ApiError`, domain exceptions, `GlobalExceptionHandler`, `ClockConfig`,
  `SecurityConfig`, `PasswordEncoder`.
- `users`: `User`, `Role`, `UserStatus`, `UserRepository`, `UserController` (`/users/me`).
- `auth`: `AuthController`, `AuthService`, `JwtService`, `JwtAuthFilter`, `AuthPrincipal`, DTOs.
- `infra/docker-compose.yml`: MongoDB 7 single-node replica set `rs0`.
- Testcontainers scaffold and a context-load test.

### Known issues present at baseline (fixed later)

- Duplicate `userStatus` field on `User`.
- Broken Maven wrapper properties.
- Boot 4 Mongo URI key mismatch.
- JwtAuthFilter double-registration risk.
- Tests used `mongo:latest` instead of a pinned replica-set image.
