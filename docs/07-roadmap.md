# Roadmap, Pending Work, and Limitations

> Status as of 2026-12-16. Only items under "Completed" are verified in code. Everything else is
> future work and must not be described as implemented.

## 1. Snapshot

- Completed and verified: **Part A - backend business core (users, auth + refresh, CORS, shops,
  devices)**, the **printing queue core** (walk-in jobs, claim/lease, attempts, fail/requeue,
  reprints, receipts, pickup verification, schedulers), and the **document storage / anonymous QR
  upload flow** (private S3, QR sessions, public upload/tracking, rate limiting, download
  authorization). Phase 9 adds **multi-file web uploads, images, TXT/DOCX conversion, and batch
  tracking**.
- In progress: **none**.
- Blocking issues: none for the verified backend core.
- Next planned milestone: **encrypted local copies on shop devices and clients**.

## 2. In progress

Nothing is currently half-implemented. If work begins, list it here with the exact remaining steps
and the files involved, and move it to Completed only after `./mvnw test` is green.

## 3. Completed (verified)

| Area | Evidence |
| --- | --- |
| Users, roles, status, unique lowercased email | `users/*`, `AuthIntegrationTest` |
| Register/login, JWT access tokens, disabled user handling | `auth/*`, `AuthIntegrationTest` |
| Refresh token rotation, family revocation, logout, TTL | `auth/*`, `RefreshTokenIntegrationTest` |
| CORS allowlist + prod wildcard guard | `SecurityConfig`, `application.yml` |
| Shops, settings, membership, last-owner protection | `shops/*`, `ShopAuthorizationTest` |
| Devices, heartbeat, revocation, access guard | `devices/*`, `DeviceIntegrationTest` |
| Walk-in jobs, status machine, claim/lease, attempts, fail/requeue | `printing/*`, `attempts/*`, `JobStateMachineTest`, `ClaimConcurrencyTest`, `CompleteIdempotencyTest`, `ReprintTest`, `FailRequeueTest`, `LeaseExpiryTest` |
| Receipts, per-shop numbers, pricing, UPI URI, pickup verification | `receipts/*`, `printing/PickupCodeTest`, `ReceiptNumberTest`, `PricingTest` |
| Multi-instance-safe lease reconciler and scheduled-job promoter | `printing/JobScheduler*` |
| Private S3 storage, presigned URLs, MinIO dev/test support | `storage/*`, `S3StorageMinioTest` |
| QR sessions, public QR info/uploads/tracking/delete-now, PDF validation | `qrsessions/*`, `publicapi/*`, `QrSessionTest`, `UploadFlowTest`, `PdfValidationTest`, `PublicTrackingTest` |
| Multi-file web uploads, image normalization/merge, TXT/DOCX server conversion, batch tracking | `publicapi/DocumentConversionService`, `web/src/lib/uploads.ts`, `web/src/lib/batch.ts`, `web/src/pages/customer/ShopQrPage.tsx`, `DocumentUploadTest`, `web/src/lib/uploads.test.ts`, `web/src/pages/customer/ShopQrPage.test.tsx` |
| Public rate limiting and device download authorization | `ratelimit/*`, `printing/JobDownloadService`, `RateLimitTest`, `DownloadAuthorizationTest` |
| 24h retention cleanup, exponential backoff, deletion proof | `retention/*`, `RetentionTest`, `CleanupConcurrencyTest`, `MinioRetentionFlowTest` |
| Safe audit trail for claim/complete/fail/reprint/delete-now/device revoke/QR | `audit/*` |
| Realtime shop events (REST replay + JWT SSE) | `events/*`, `EventStreamTest` |
| Integration test base with Mongo 7 replica set | `MongoTestBase`, `05-testing.md` |
| This documentation set | `docs/*` |

## 4. Part B - Documents and file storage (core implemented)

Implemented: QR upload flow, S3 storage/presigned URLs, PDF validation, public tracking and
delete-now, download authorization, rate limiting, and download/claim/reprint expiry enforcement.
Implemented: scheduled 24h cloud-object cleanup with durable `cleanup_tasks`, locking, exponential
backoff, stuck-upload handling, and deletion proof in job/receipt responses.
Implemented: multi-file web uploads (PDF/image merge), safe JPEG/PNG/TXT/DOCX conversion to PDF,
batch tracking, and separate-job uploads under `QrSession.maxUploads`.
Still planned: encrypted local copies on shop devices.

Open design questions to resolve before coding: QR token format and expiry, upload authorization
model for anonymous customers, encryption scheme/key management, and idempotency strategy.

## 5. Later parts (Not Started)

### Part C - Print queue and jobs (delivered, except customer-QR creation)

- Server-authoritative queue per shop. Implemented for walk-in jobs.
- Claim/attempt/reprint flows use `DeviceAccessService.requireUsable(...)`. Implemented.
- State machine, optimistic locking, idempotency (`Idempotency-Key`). Implemented.
- Receipts kept forever, per-shop numbering, pricing, UPI URI. Implemented.
- Pagination and device-scoped authorization tests. Implemented.
- Remaining: customer-QR job creation/upload wiring and document lifecycle.

### Part D - Payments and subscriptions (cash/UPI delivered, manual verification)

- Cash/UPI method selection, shop `upiId`/`upiPayeeName`/`acceptsCash`/`acceptsUpi` settings,
  server-built `upi://pay` deep links, customer "I have paid" -> `PENDING_VERIFICATION`, and
  shopkeeper mark-paid/reset are implemented across backend, web, and mobile.
- Money stays `long` paise; pricing uses per-page BW/color and duplex discount.
- Subscription state machine beyond `TRIAL` remains planned.
- Automated UPI webhook/callback verification and subscription billing remain planned.

### Part E - Clients

- Web app (React + TypeScript + Vite).
- Mobile app (React Native/Expo, Android first).
- Desktop (Electron, later).
- Shared package (`packages/shared`) for API types.
- Client-side secure storage of refresh tokens; CSP/XSS hardening for the web client.

### Part F - Delivery and operations (local Docker delivered)

- `backend/Dockerfile` with LibreOffice + Noto fonts and an optional `backend` service in
  `infra/docker-compose.yml` are implemented for local runs. Nginx/TLS and production deployment
  remain planned.
- Private S3 configuration; secrets management.
- Observability (logs, metrics, traces), alerts, backups.
- CI pipeline running `./mvnw test`, image build, and deployment.

## 6. Cross-cutting hardening backlog (Planned)

Priority order suggested:

1. **Access-token revocation or short-lived token + refresh-on-401 strategy** for immediate logout
   and instant disable enforcement.
2. **Rate limiting** for `/api/v1/auth/**` (login/refresh brute force).
3. **Email verification / admin approval** for `SHOPKEEPER` registration (open signup is unsafe).
4. **Password reset** flow.
5. **Transactional refresh rotation** (Mongo transaction) to close the crash window.
6. **Audit logging** for membership, settings, device revocation, and future job actions.
7. **CORS/prod configuration tests** and a configuration validation test suite.
8. **Malformed/invalid-enum API tests** (code already returns 400).
9. **TTL behavior test** (verify expiry removal over time in a disposable DB).
10. **OpenAPI/Swagger** generation and contract tests.
11. **Idempotency store** for write endpoints (the header is already CORS-allowed).
12. **Consistent list filtering** (for example, optionally exclude revoked devices).

## 7. Known limitations (current code)

| Limitation | Impact | Planned resolution |
| --- | --- | --- |
| Access tokens cannot be revoked | Logout/disable does not invalidate an already-issued token for up to 15 min | Token version/denylist or shorter TTL |
| Open role selection at registration | Anyone can become a `SHOPKEEPER` | Invite/admin approval |
| No rate limiting | Brute force possible | Edge or app-level limiter |
| Refresh rotation not transactional | Rare window with two valid tokens | Mongo transaction |
| No file/job/payment domains | Product not usable end-to-end yet | Parts B-D |
| No clients | API only | Part E |
| No deployment manifests/CI | Manual run only | Part F |
| Root `README.md` empty | Onboarding relies on `docs/` | Fill README with a short pointer |
| `deviceLabel` always null | Limited multi-device token attribution | Accept device label on auth or a device-scoped token endpoint |
| Device `pushToken` returned to members | Minor privacy exposure | Review response shape before notifications ship |
| No DB-level referential integrity | Orphaned references possible if deletes are added later | Validate in services or add cleanup jobs |
| DOCX conversion is text-only | Tables, images, headers, and formatting are not reproduced | Add rich DOCX rendering if required |
| Non-WinAnsi TXT/DOCX text becomes `?` | Hindi/other scripts may not render | Bundle a Unicode font and embed it in PDFs |
| WebP is not accepted directly by the backend | Non-web clients must send JPEG/PNG | Add a pure-Java WebP decoder |
| TXT/DOCX page previews are estimates | Final page count is confirmed after conversion | Share pagination metrics with the client |
| Batch grouping is tab-only | Batch navigation is lost on another device/tab | Persist a server-side batch id |

## 8. Definition of done for any future task

A task is complete only when all of the following are true:

1. Code is implemented following `RULES.md` (services own authz, DTOs out, indexed queries, injected
   clock, long paise, no secret logging).
2. `cd backend && ./mvnw test` is green.
3. New tests cover the new behavior and no existing test was weakened.
4. The relevant docs are updated: `CHANGELOG.md`, the phase document, and the affected reference
   docs (`02-database.md`, `03-api-reference.md`, `04-security.md`, `05-testing.md`, this roadmap).
