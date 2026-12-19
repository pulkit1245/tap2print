# Tap2Print

QR-based printing for local print shops. A customer scans a shop QR, uploads PDFs, images, or
office documents without an account, and every authorized shop device sees one server-authoritative
queue. Office and text files are converted to PDF server-side with LibreOffice and multiple files
are converted/merged into one PDF job. Customers can choose cash or UPI payment; the shop verifies
and marks the job paid. Receipts are kept forever; uploaded documents are deleted 24 hours after
upload.

## Repository

| Path | Purpose |
| --- | --- |
| `backend/` | Spring Boot 4, Java 21, MongoDB 7 API |
| `docs/` | Architecture, database, API, security, testing, and phase history |
| `infra/` | Local MongoDB replica set, MinIO, and optional backend container (`docker compose up`) |
| `web/` | Customer QR upload, tracking/payment, and shopkeeper console (React + Vite) |
| `mobile/` | React Native / Expo app for customers and shop devices |
| `packages/shared/` | Shared API client, types, upload helpers, and generated OpenAPI schema |

## Run

### Prerequisites

- JDK 21 and Docker (Testcontainers starts MongoDB 7 and MinIO).
- **LibreOffice** (`soffice`) on the host for `.doc/.docx/.odt/.rtf/.pptx/.xlsx` conversion. TXT and
  DOCX still have a text-only fallback if LibreOffice is unavailable; legacy DOC, ODT, RTF, PPTX
  and XLSX fail with a safe `400` instead.
- **Noto fonts** so LibreOffice renders Latin and Devanagari (Hindi) text correctly:
  - Debian/Ubuntu: `sudo apt-get install -y libreoffice-writer libreoffice-calc libreoffice-impress fonts-noto-core fonts-noto-devanagari`
  - macOS: `brew install --cask libreoffice` plus the Noto fonts packages.
  - Windows: install LibreOffice and add `soffice.exe` to `PATH`, or set `LIBREOFFICE_PATH` to its
    full path.
- Conversion settings (optional): `LIBREOFFICE_PATH` (default `soffice`),
  `app.conversion.timeout-seconds` (default 30), `app.conversion.max-output-bytes` (default 100 MB).

### Local backend

```bash
cd infra && docker compose up -d
cd ../backend
./mvnw test                 # Testcontainers MongoDB 7 + MinIO
./mvnw spring-boot:run
```

### Docker backend (LibreOffice + fonts included)

```bash
cd infra
docker compose --profile app up -d --build
```

The backend image (`backend/Dockerfile`) installs `libreoffice-writer`, `libreoffice-calc`,
`libreoffice-impress`, `fonts-noto-core`, and `fonts-noto-devanagari`. The `minio-init` service
creates the `tap2print` bucket for local development.

Base URL: `http://localhost:8080/api/v1`. Protected routes need
`Authorization: Bearer <accessToken>`. Full details are in
[`docs/03-api-reference.md`](docs/03-api-reference.md).

## Public API (no account)

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/auth/register` | Create an account |
| POST | `/api/v1/auth/login` | Access + refresh tokens |
| POST | `/api/v1/auth/refresh` | Rotate refresh token |
| POST | `/api/v1/auth/logout` | Revoke refresh family |
| GET | `/api/v1/public/qr/{token}` | Shop name, paper sizes, prices, limits |
| POST | `/api/v1/public/qr/{token}/uploads` | Create job + presigned upload URL(s) (`Idempotency-Key`); `parts[]` for combined multi-file jobs |
| POST | `/api/v1/public/uploads/{jobId}/complete` | Validate/convert/merge to PDF, compute one page count and price, queue job (`X-Upload-Token`) |
| GET | `/api/v1/public/track/{trackingToken}` | Public status/timeline and payment state |
| DELETE | `/api/v1/public/track/{trackingToken}/document` | Delete the document now (not while printing) |
| POST | `/api/v1/public/track/{trackingToken}/payment/method` | Select `CASH` or `UPI` |
| POST | `/api/v1/public/track/{trackingToken}/payment/upi-intent` | Server-built `upi://pay` deep link (authoritative amount) |
| POST | `/api/v1/public/track/{trackingToken}/payment/submitted` | "I have paid" -> `PENDING_VERIFICATION` with optional UTR/note |

## Authenticated API

| Group | Endpoints |
| --- | --- |
| Users | `GET /users/me` |
| Shops | `POST /shops`, `GET /shops/mine`, `GET /shops/{id}`, `PATCH /shops/{id}/settings`, members |
| Devices | `POST/GET /shops/{id}/devices`, `POST /devices/{id}/heartbeat`, `DELETE /shops/{id}/devices/{deviceId}` |
| QR sessions | `POST /shops/{id}/qr-sessions`, `DELETE /shops/{id}/qr-sessions/{sessionId}` |
| Jobs | `POST/GET /shops/{id}/printing-jobs`, `GET /printing-jobs/{id}`, cancel, requeue, claim, reprints, pickup, download authorization, payment mark-paid/reset |
| Attempts | `POST /print-attempts/{id}/complete`, `/fail`, `/extend-lease` |
| Receipts | `GET /printing-jobs/{id}/receipts`, `GET /receipts/{id}`, `GET /shops/{id}/receipts` |
| Realtime | `GET /shops/{id}/events?since={seq}`, `GET /shops/{id}/events/stream` (SSE, `Last-Event-ID`) |

Job and receipt responses include `documentDeletedAt`, read from the job at response time. This is
the deletion proof: receipts are never rewritten, but they always show the current document state.

## Payments

Jobs and receipts expose `paymentMethod` (`CASH`, `UPI`, or `null`), `paymentStatus`
(`UNPAID`, `PENDING_VERIFICATION`, `PAID`), `amountDueMinor` (paise), `paymentReference`, and
`paidAt`. Shop settings add `upiPayeeName`, `acceptsCash`, and `acceptsUpi`; `upiId` is validated as
a UPI VPA. The public tracking response exposes only safe payment info (`upiEnabled`,
`cashEnabled`, payee display name, and never secrets). The server builds UPI links from the
authoritative price and shop settings (`upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...`). Customers
select cash or UPI; "I have paid" moves a UPI job to `PENDING_VERIFICATION` with an optional UTR.
A shop member marks the job `PAID` (cash or UPI) or resets it to `UNPAID`; each change writes a
`PAYMENT_UPDATED` shop event and an audit event without storing UTRs in audit metadata.

## Document conversion and combined uploads

Public uploads accept PDF, JPEG, PNG, WEBP (normalized to JPEG by clients), TXT, DOCX, DOC, ODT,
RTF, PPTX, and XLSX. Images are normalized client-side; office/text files are uploaded raw and
converted to PDF server-side with isolated LibreOffice headless runs (`--norestore --nologo
--nodefault --nofirststartwizard`, unique `-env:UserInstallation`, strict timeout with process kill,
and cleanup in `finally`). For two or more files, the create-upload request carries ordered
`parts[]`, returns one presigned URL per part, and `complete` converts/validates each part, merges
them in order into a single PDF, stores that PDF, deletes the raw parts, and applies one page count,
price, and pickup code. Page counts are enforced against `maxPagesPerJob` after conversion.

## Retention, audit, realtime

- `cleanup_tasks` are created for expired jobs and for uploads stuck over one hour. A scheduled
  worker claims each task with a two-minute lock, deletes the object, records `deletedAt`, and sets
  the job `EXPIRED` (or `UPLOAD_FAILED` for stuck uploads). Failures retry with exponential
  backoff up to ten attempts, then become `FAILED` with an ERROR log. A job that is `PRINTING`
  under a valid lease is never expired or deleted early.
- `audit_events` record claim, complete, fail, reprint, delete-now, device revoke, and QR creation
  with opaque ids only (never filenames or tokens).
- `shop_events` provide a per-shop increasing `seq`, are written in the same transaction as the
  job state change, expire after 48 hours, and drive the REST replay and SSE stream. Events are
  hints; REST list endpoints remain the source of truth.
