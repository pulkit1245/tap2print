# API Reference

> Status: Implemented / Verified. Last verified 2026-12-19.
> Base path: `/api/v1`. All bodies are JSON (`Content-Type: application/json`) unless noted.
> Protected routes require `Authorization: Bearer <accessToken>`.

## 1. Authentication summary

- Public: `/api/v1/auth/**` and `/actuator/health`.
- Everything else requires a valid access token.
- On success, auth endpoints return `AuthResponse`:

```json
{
  "accessToken": "<jwt>",
  "refreshToken": "<opaque 256-bit token>",
  "tokenType": "Bearer",
  "expiresInSeconds": 900,
  "user": { "id": "...", "email": "a@b.com", "displayName": "A", "role": "SHOPKEEPER" }
}
```

- Access token lifetime: 15 minutes. Refresh token lifetime: 30 days.
- Refresh tokens are sent in the request body, never in cookies.

## 2. Endpoint index

| # | Method | Path | Auth | Request | Success |
| --- | --- | --- | --- | --- | --- |
| 1 | POST | `/api/v1/auth/register` | public | `RegisterRequest` | 201 `AuthResponse` |
| 2 | POST | `/api/v1/auth/login` | public | `LoginRequest` | 200 `AuthResponse` |
| 3 | POST | `/api/v1/auth/refresh` | public | `RefreshRequest` | 200 `AuthResponse` |
| 4 | POST | `/api/v1/auth/logout` | public | `RefreshRequest` | 204 |
| 5 | GET | `/api/v1/users/me` | bearer | - | 200 `UserSummary` |
| 6 | POST | `/api/v1/shops` | SHOPKEEPER | `CreateShopRequest` | 201 `ShopResponse` |
| 7 | GET | `/api/v1/shops/mine` | bearer | `page`, `size` | 200 `PageResponse<ShopResponse>` |
| 8 | GET | `/api/v1/shops/{id}` | active shop member | - | 200 `ShopResponse` |
| 9 | PATCH | `/api/v1/shops/{id}/settings` | OWNER | `UpdateShopSettingsRequest` | 200 `ShopSettingsResponse` |
| 10 | POST | `/api/v1/shops/{id}/members` | OWNER | `AddMemberRequest` | 201 `ShopMemberResponse` |
| 11 | DELETE | `/api/v1/shops/{id}/members/{userId}` | OWNER | - | 204 |
| 12 | POST | `/api/v1/shops/{id}/devices` | active shop member | `RegisterDeviceRequest` | 201 `DeviceResponse` |
| 13 | GET | `/api/v1/shops/{id}/devices` | active shop member | `page`, `size` | 200 `PageResponse<DeviceResponse>` |
| 14 | POST | `/api/v1/devices/{id}/heartbeat` | device owner + member | - | 200 `DeviceResponse` |
| 15 | DELETE | `/api/v1/shops/{id}/devices/{deviceId}` | OWNER | - | 204 |
| 16 | POST | `/api/v1/shops/{id}/printing-jobs` | active member | `CreateWalkInJobRequest` + `Idempotency-Key` | 201 `WalkInJobCreatedResponse` |
| 17 | GET | `/api/v1/shops/{id}/printing-jobs` | active member | `status=A,B`, `page`, `size` | 200 `PageResponse<PrintingJobResponse>` |
| 18 | GET | `/api/v1/printing-jobs/{id}` | job shop member | - | 200 `PrintingJobResponse` |
| 19 | POST | `/api/v1/printing-jobs/{id}/cancel` | job shop member | - | 200 `PrintingJobResponse` |
| 20 | POST | `/api/v1/printing-jobs/{id}/requeue` | job shop member | - | 200 `PrintingJobResponse` |
| 21 | POST | `/api/v1/printing-jobs/{id}/claim` | member + usable device | `ClaimRequest` | 200 `ClaimResponse` |
| 22 | POST | `/api/v1/printing-jobs/{id}/verify-pickup` | job shop member | `VerifyPickupRequest` | 200 `PickupVerificationResponse` |
| 23 | POST | `/api/v1/printing-jobs/{id}/reprints` | member + usable device | `ReprintRequest` + `Idempotency-Key` | 201 `PrintAttemptResponse` |
| 24 | POST | `/api/v1/print-attempts/{id}/complete` | owning device | `CompleteAttemptRequest` + `Idempotency-Key` | 200 `ReceiptResponse` |
| 25 | POST | `/api/v1/print-attempts/{id}/fail` | owning device | `FailAttemptRequest` | 200 `PrintAttemptResponse` |
| 26 | POST | `/api/v1/print-attempts/{id}/extend-lease` | owning device | `ExtendLeaseRequest` | 200 `LeaseResponse` |
| 27 | GET | `/api/v1/printing-jobs/{id}/receipts` | job shop member | `page`, `size` | 200 `PageResponse<ReceiptResponse>` |
| 28 | GET | `/api/v1/receipts/{id}` | receipt shop member | - | 200 `ReceiptResponse` |
| 29 | GET | `/api/v1/shops/{id}/receipts` | active member | `from`, `to`, `page`, `size` | 200 `PageResponse<ReceiptResponse>` |
| 30 | GET | `/actuator/health` | public | - | 200 health document |
| 31 | GET | `/api/v1/shops/{id}/events` | active member | `since` | 200 `List<ShopEventResponse>` (max 200) |
| 32 | GET | `/api/v1/shops/{id}/events/stream` | active member | `since`, `Last-Event-ID` | `text/event-stream` |
| 33 | GET | `/api/v1/public/qr/{token}` | public | - | 200 `PublicQrInfoResponse` |
| 34 | POST | `/api/v1/public/qr/{token}/uploads` | public | `PublicUploadRequest` + `Idempotency-Key` | 201 `PublicUploadCreatedResponse` |
| 35 | POST | `/api/v1/public/uploads/{jobId}/complete` | public | `X-Upload-Token` | 200 `PublicUploadCompleteResponse` |
| 36 | GET | `/api/v1/public/track/{trackingToken}` | public | - | 200 `PublicTrackingResponse` |
| 37 | DELETE | `/api/v1/public/track/{trackingToken}/document` | public | - | 204 |
| 38 | POST | `/api/v1/public/track/{trackingToken}/payment/method` | public | `SelectPaymentMethodRequest` | 200 `PublicTrackingResponse` |
| 39 | POST | `/api/v1/public/track/{trackingToken}/payment/upi-intent` | public | - | 200 `UpiIntentResponse` |
| 40 | POST | `/api/v1/public/track/{trackingToken}/payment/submitted` | public | `UpiSubmittedRequest` (optional `reference`) | 200 `PublicTrackingResponse` |
| 41 | POST | `/api/v1/printing-jobs/{id}/payment/mark-paid` | job shop member | `MarkPaidRequest` | 200 `PrintingJobResponse` |
| 42 | POST | `/api/v1/printing-jobs/{id}/payment/reset` | job shop member | - | 200 `PrintingJobResponse` |

Pagination defaults: `page=0`, `size=20`; `size` is clamped to `1..100`.

## 3. Auth endpoints

### 3.1 POST `/api/v1/auth/register`

Request (`RegisterRequest`):

| Field | Type | Constraints |
| --- | --- | --- |
| `email` | string | required, valid email; normalized to lowercase |
| `password` | string | required, 8..72 characters |
| `displayName` | string | required, <= 100 characters |
| `role` | enum | required, `SHOPKEEPER` or `CUSTOMER` |

Responses:

- `201` with `AuthResponse`.
- `400` validation failure (short password, invalid email, missing field, bad role).
- `409` email already registered (pre-check or unique-index race).

> Note: registration is open; the client chooses the role. There is no invite/admin approval yet.

### 3.2 POST `/api/v1/auth/login`

Request (`LoginRequest`): `email` (required, email), `password` (required).

- `200` with `AuthResponse`.
- `401` for unknown email, wrong password, or `DISABLED` user (identical message: "Invalid email or
  password").

### 3.3 POST `/api/v1/auth/refresh`

Request (`RefreshRequest`): `refreshToken` (required, non-blank).

- `200` with a new `AuthResponse` (new access token and a new refresh token in the same family).
- `401` if the token is unknown, revoked, expired, belongs to a missing user, or the user is disabled.
- Reusing a previously rotated (revoked) token revokes the **entire family** and returns `401`.

### 3.4 POST `/api/v1/auth/logout`

Request (`RefreshRequest`): `refreshToken`.

- `204` always (idempotent, including unknown tokens).
- Revokes every active token in the presented token's family.
- Does not invalidate already-issued access tokens; they expire naturally (max 15 min).

## 4. User endpoint

### GET `/api/v1/users/me`

- Requires a valid bearer token.
- `200` `UserSummary`: `{ id, email, displayName, role }`.
- `401` without/with invalid token; `404` if the user was deleted after the token was issued.

## 5. Shop endpoints

### 5.1 POST `/api/v1/shops`

- Caller must have global role `SHOPKEEPER` and status `ACTIVE`; otherwise `403`.
- The caller becomes an `OWNER` member; `subscriptionStatus` starts at `TRIAL`.
- Server sets `timezone` to `Asia/Kolkata` if omitted; invalid zones -> `400`.

Request (`CreateShopRequest`):

| Field | Type | Constraints |
| --- | --- | --- |
| `name` | string | required, <= 120 |
| `address` | string | optional, <= 250 |
| `phone` | string | optional, <= 30 |
| `timezone` | string | optional, <= 60, valid IANA zone |

- `201` `ShopResponse`.

### 5.2 GET `/api/v1/shops/mine`

- Returns shops where the caller has an `ACTIVE` membership, newest first.
- Query: `page` (default 0), `size` (default 20, max 100).
- `200` `PageResponse<ShopResponse>`.

### 5.3 GET `/api/v1/shops/{id}`

- Caller must be an `ACTIVE` member (OWNER or STAFF); otherwise `403`.
- A missing shop also returns `403` (no existence disclosure).
- `200` `ShopResponse`.

`ShopResponse`:

```json
{
  "id": "...",
  "name": "Owner Shop",
  "address": "Addr",
  "phone": "999",
  "timezone": "Asia/Kolkata",
  "settings": {
    "supportedPaperSizes": ["A4"],
    "pricePerPageBwMinor": 200,
    "pricePerPageColorMinor": 1000,
    "duplexDiscountPercent": 0,
    "maxFileSizeMb": 25,
    "maxPagesPerJob": 200,
    "upiId": null,
    "upiPayeeName": null,
    "acceptsCash": true,
    "acceptsUpi": true,
    "deleteLocalAfterPrint": true
  },
  "members": [
    { "userId": "...", "role": "OWNER", "status": "ACTIVE", "addedAt": "..." }
  ],
  "subscriptionStatus": "TRIAL",
  "createdAt": "...",
  "updatedAt": "..."
}
```

### 5.4 PATCH `/api/v1/shops/{id}/settings`

- Caller must be an `ACTIVE` OWNER; otherwise `403`.
- Partial update: omitted/`null` fields are unchanged.
- Returns `200` `ShopSettingsResponse` (same shape as `settings` above).

Request (`UpdateShopSettingsRequest`, all optional):

| Field | Type | Constraints |
| --- | --- | --- |
| `supportedPaperSizes` | string[] | entries non-blank; empty array rejected (`400`) |
| `pricePerPageBwMinor` | long | `>= 0` |
| `pricePerPageColorMinor` | long | `>= 0` |
| `duplexDiscountPercent` | int | `0..50` |
| `maxFileSizeMb` | int | `1..50` (hard max 50) |
| `maxPagesPerJob` | int | `>= 1` |
| `upiId` | string | <= 100; blank becomes `null`; must match a UPI VPA (`name@bank`) |
| `upiPayeeName` | string | <= 120; blank becomes `null`; defaults to the shop name when building UPI links |
| `acceptsCash` | boolean | Enables cash payment at the counter (default `true`) |
| `acceptsUpi` | boolean | Enables UPI payment when `upiId` is set (default `true`) |
| `deleteLocalAfterPrint` | boolean | - |

- `400` on any range/validation failure.

### 5.5 POST `/api/v1/shops/{id}/members`

- Caller must be an `ACTIVE` OWNER; otherwise `403`.
- Request (`AddMemberRequest`): `email` (required, valid email; normalized lowercase).
- Target user must exist (`404` otherwise), have role `SHOPKEEPER` (`400` otherwise), and be `ACTIVE`
  (`400` otherwise).
- If already an `ACTIVE` member -> `409`.
- If previously `REMOVED` -> reactivated as `STAFF` with a new `addedAt`.
- `201` `ShopMemberResponse`: `{ userId, role, status, addedAt }` (role is `STAFF`).

### 5.6 DELETE `/api/v1/shops/{id}/members/{userId}`

- Caller must be an `ACTIVE` OWNER; otherwise `403`.
- Target must be an active member; otherwise `404`.
- Marks `status = REMOVED`. Does not delete the entry.
- Removing the last active OWNER -> `400` ("Cannot remove the last owner").
- `204` on success.

## 6. Device endpoints

### 6.1 POST `/api/v1/shops/{id}/devices`

- Caller must be an `ACTIVE` shop member (OWNER or STAFF); otherwise `403`.
- The caller becomes the device `userId`. `lastSeenAt` and `createdAt` are set to now.

Request (`RegisterDeviceRequest`):

| Field | Type | Constraints |
| --- | --- | --- |
| `platform` | enum | required, `WINDOWS`, `ANDROID`, `IOS`, `WEB` |
| `name` | string | required, <= 120 |
| `pushToken` | string | optional, <= 500 |

- `201` `DeviceResponse`.

`DeviceResponse`:

```json
{
  "id": "...",
  "shopId": "...",
  "userId": "...",
  "platform": "WINDOWS",
  "name": "Counter PC",
  "pushToken": "push-token",
  "lastSeenAt": "...",
  "createdAt": "...",
  "revokedAt": null
}
```

### 6.2 GET `/api/v1/shops/{id}/devices`

- Caller must be an `ACTIVE` member; otherwise `403`.
- Returns all devices for the shop (including revoked ones), newest first.
- Query: `page`, `size`.
- `200` `PageResponse<DeviceResponse>`.

### 6.3 POST `/api/v1/devices/{id}/heartbeat`

- The caller must own the device, the device must be unrevoked, belong to the same shop the caller is
  a member of, and the caller must still be an active member. Any failure -> `403`.
- Updates `lastSeenAt` to now.
- `200` `DeviceResponse`.

### 6.4 DELETE `/api/v1/shops/{id}/devices/{deviceId}`

- Caller must be an `ACTIVE` OWNER of the shop; otherwise `403`.
- The device must belong to the path shop; otherwise `403`.
- Sets `revokedAt` once (idempotent if already revoked).
- `204` on success.

## 7. Printing endpoints

All printing operations are shop-scoped. The service loads the job/attempt/receipt first, then calls
`ShopAccessService.requireMember(shopId, userId)`. Claim, completion, failure and reprints also call
`DeviceAccessService.requireUsable(deviceId, userId, shopId)`. `Idempotency-Key` is required for
walk-in creation, attempt completion and reprints; a missing/blank key is `400`.

### Job status values

`CREATED`, `UPLOADING`, `UPLOAD_FAILED`, `SCHEDULED`, `QUEUED`, `PRINTING`, `PRINT_FAILED`,
`PRINTED`, `CANCELLED`, `EXPIRED`. Any transition not allowed by the state machine returns `409`
(`JOB_STATE_CONFLICT` or a more specific conflict message).

### 7.1 Walk-in creation and jobs

| Method | Path | Request / query | Success |
| --- | --- | --- | --- |
| POST | `/api/v1/shops/{id}/printing-jobs` | `CreateWalkInJobRequest`, `Idempotency-Key` | `201 WalkInJobCreatedResponse` |
| GET | `/api/v1/shops/{id}/printing-jobs` | `status` (repeatable or comma-separated), `page`, `size` | `200 PageResponse<PrintingJobResponse>` |
| GET | `/api/v1/printing-jobs/{id}` | - | `200 PrintingJobResponse` |
| POST | `/api/v1/printing-jobs/{id}/cancel` | - | `200 PrintingJobResponse` |
| POST | `/api/v1/printing-jobs/{id}/requeue` | - | `200 PrintingJobResponse` |

Walk-in creation creates `QUEUED`, sets `expiresAt = now + 24h`, and returns a 6-digit
`pickupCode` **once**. Repeating with the same `Idempotency-Key` returns the original job with
`pickupCode = null`. The request uses nested `options` and `document` metadata:

```json
{
  "customerLabel": "Walk-in customer",
  "options": {
    "copies": 2,
    "color": "BW",
    "paperSize": "A4",
    "duplex": true,
    "pageRange": "1-3,5"
  },
  "document": {
    "filename": "ticket.pdf",
    "contentType": "application/pdf",
    "sizeBytes": 1024,
    "pageCount": 10,
    "checksumSha256": null
  }
}
```

`PrintingJobResponse` exposes job id/shop/status/timestamps/expiry/schedule/source/customer label,
options, sanitized document summary, `pickupVerifiedAt`, `pickupLocked`, `documentDeletedAt`,
`version`, and payment state: `paymentMethod` (`CASH`, `UPI`, or `null`), `paymentStatus`
(`UNPAID`, `PENDING_VERIFICATION`, `PAID`), `amountDueMinor` (paise), `paymentReference`, and
`paidAt`. `documentDeletedAt` is read from the job at response time, so it is the deletion proof.
It never exposes `objectKey`, file checksum, pickup hash, tracking-token hash, upload-part object
keys, or claim device details.

List ordering: when the requested statuses are only `QUEUED` and/or `SCHEDULED`, results are oldest
first (`createdAt ASC`); otherwise newest first (`createdAt DESC`).

Cancel works only from `QUEUED`, `SCHEDULED` or `PRINT_FAILED`. Requeue works only from
`PRINT_FAILED`.

### 7.2 Claim and lease

| Method | Path | Request | Success |
| --- | --- | --- | --- |
| POST | `/api/v1/printing-jobs/{id}/claim` | `{ "deviceId": "..." }` | `200 ClaimResponse` |
| POST | `/api/v1/print-attempts/{id}/extend-lease` | `{ "deviceId": "..." }` | `200 LeaseResponse` |

`ClaimResponse`: `{ jobId, attemptId, leaseExpiresAt }`. The default lease is 5 minutes. A losing
concurrent claim gets `409 JOB_ALREADY_CLAIMED`; an expired job also gets `409`. Extending the lease
is allowed only for the claiming device and caps the total lease at 30 minutes from `claimedAt`.
Expired leases are cleaned by the scheduler, which marks the attempt `ABANDONED` and the job
`PRINT_FAILED`.

### 7.3 Attempts, failure and reprints

| Method | Path | Request / header | Success |
| --- | --- | --- | --- |
| POST | `/api/v1/print-attempts/{id}/complete` | `{ "printerLabel": "..." }`, `Idempotency-Key` | `200 ReceiptResponse` |
| POST | `/api/v1/print-attempts/{id}/fail` | `{ "reason": "...", "note": "...", "requeue": true }` | `200 PrintAttemptResponse` |
| POST | `/api/v1/printing-jobs/{id}/reprints` | `{ "deviceId": "..." }`, `Idempotency-Key` | `201 PrintAttemptResponse` |

`complete` is idempotent: repeating the call (or 10 parallel calls) returns the same receipt and
leaves exactly one receipt row. `fail` never creates a receipt. For an `ORIGINAL` attempt it moves
the job `PRINTING -> PRINT_FAILED` and then `-> QUEUED` when `requeue=true`; a `REPRINT` failure
leaves the job `PRINTED`.

Reprints require a `PRINTED`, non-expired job. A concurrent second reprint gets
`409 REPRINT_ALREADY_IN_PROGRESS`; the job never leaves `PRINTED`.

### 7.4 Pickup verification

`POST /api/v1/printing-jobs/{id}/verify-pickup` with `{ "code": "123456" }`.

- Wrong code (not yet locked): `400`.
- Fifth wrong code or any attempt while locked: `409 PICKUP_LOCKED` (15-minute lock).
- Correct code: `200 PickupVerificationResponse` and `pickupVerifiedAt` is set.

### 7.5 Receipts

| Method | Path | Query | Success |
| --- | --- | --- | --- |
| GET | `/api/v1/printing-jobs/{id}/receipts` | `page`, `size` | `200 PageResponse<ReceiptResponse>` |
| GET | `/api/v1/receipts/{id}` | - | `200 ReceiptResponse` |
| GET | `/api/v1/shops/{id}/receipts` | `from`, `to`, `page`, `size` | `200 PageResponse<ReceiptResponse>` |

`ReceiptResponse` includes `receiptNumber`, shop/job/attempt ids, original receipt id, type, pages,
copies, color, duplex, `amountMinor`, `currency=INR`, `issuedAt`, `documentDeletedAt`, `shopName`,
payment fields (`paymentMethod`, `paymentStatus`, `amountDueMinor`, `paymentReference`, `paidAt`),
and `upiUri` when UPI is enabled for the shop (`upiId` set and `acceptsUpi=true`). Receipt rows are
never rewritten; `documentDeletedAt` and live payment state are read from the related job when the
receipt is serialized (the stored payment fields are a snapshot from issuance).

```
upi://pay?pa=<upiId>&pn=<payeeName>&am=<rupees, 2 decimals>&cu=INR&tn=<receiptNumber>
```

`payeeName` is `settings.upiPayeeName` when set, otherwise the shop name, and `am` is computed
from the authoritative job amount. Each value is URL-encoded. Receipts have no update or delete
endpoint.

### 7.6 Realtime shop events

`GET /api/v1/shops/{id}/events?since={seq}` returns up to 200 events with `seq > since`, ascending.
`ShopEventResponse`: `{ id, shopId, seq, type, jobId, createdAt }`.

`GET /api/v1/shops/{id}/events/stream` returns SSE with the same DTO as data, `id` = `seq`, and the
event type as the SSE event name. It replays every missed event after `since` / `Last-Event-ID`
(header wins when larger), then streams live events, sending a comment heartbeat every 25 seconds.
The emitter is removed on completion, timeout, or error. Events are hints only: clients must use
the REST job lists to rebuild authoritative state.

Event types: `JOB_CREATED`, `JOB_QUEUED`, `JOB_CLAIMED`, `JOB_PRINTED`, `JOB_FAILED`,
`JOB_REQUEUED`, `JOB_CANCELLED`, `JOB_EXPIRED`, `DEVICE_REVOKED`, `PAYMENT_UPDATED`. Events expire
after 48 hours.

### 7.7 Shopkeeper payment endpoints

| Method | Path | Request | Success |
| --- | --- | --- | --- |
| POST | `/api/v1/printing-jobs/{id}/payment/mark-paid` | `MarkPaidRequest` | `200 PrintingJobResponse` |
| POST | `/api/v1/printing-jobs/{id}/payment/reset` | - | `200 PrintingJobResponse` |

- Requires an `ACTIVE` member of the job's shop; otherwise `403`.
- `MarkPaidRequest`: `{ "method": "CASH" | "UPI", "reference": "optional UTR/note <= 64" }`.
  `method` is required. The server sets `paymentStatus=PAID`, `paidAt=now`, recomputes
  `amountDueMinor`, and overwrites `paymentReference` with the trimmed request value (`null` clears
  it). It records a `PAYMENT_UPDATED` shop event and a `PAYMENT_MARK_PAID` audit event (metadata has
  only `jobId` and `method`; never the reference).
- `reset` sets `paymentStatus=UNPAID`, clears `paymentMethod`, `paymentReference`, and `paidAt`,
  records `PAYMENT_UPDATED` and `PAYMENT_RESET`.
- Both mutate atomically and increment `version`. Receipts reflect the live payment state.

## 8. Public QR endpoints (anonymous)

These endpoints are used by customers who scan a shop QR. They never require a bearer token; QR
tokens are single-use upload sessions with a short TTL (`app.qr.ttl-minutes`, default 10) and a
per-session upload cap (`QrSession.maxUploads`, default 20).

### 8.1 GET `/api/v1/public/qr/{token}`

`PublicQrInfoResponse`:

```json
{
  "shopName": "Owner Shop",
  "paperSizes": ["A4"],
  "pricePerPageBwMinor": 200,
  "pricePerPageColorMinor": 1000,
  "maxFileSizeMb": 25,
  "maxPagesPerJob": 200,
  "maxUploads": 20,
  "remainingUploads": 20,
  "expiresAt": "2026-12-16T16:10:00Z",
  "upiEnabled": true,
  "cashEnabled": true,
  "upiId": "owner@okaxis",
  "upiPayeeName": "Owner Shop"
}
```

`upiEnabled` is true only when a valid `upiId` is configured and `acceptsUpi=true`; `upiId` is
`null` otherwise. `upiPayeeName` is the display name (`settings.upiPayeeName` or the shop name)
and is safe to show; no secrets or tokens are exposed. `maxUploads` and `remainingUploads` let the
web client warn before a multi-job batch exceeds the session cap. A missing, expired, revoked, or
unknown token is `404`.

### 8.2 POST `/api/v1/public/qr/{token}/uploads`

Creates an `UPLOADING` job and returns presigned PUT URL(s). `Idempotency-Key` is required and is
unique per shop. Repeating the same key returns the same job with a fresh upload token; repeating a
completed upload returns `409`.

`PublicUploadRequest`:

| Field | Type | Constraints |
| --- | --- | --- |
| `filename` | string | required, <= 255; sanitized for display |
| `contentType` | string | required, <= 120; allowlist below (for combined uploads, `application/pdf`) |
| `sizeBytes` | long | required, `>= 1`; must fit `ShopSettings.maxFileSizeMb` |
| `options` | `PrintOptionsRequest` | required; `paperSize` must be supported |
| `scheduledFor` | instant | optional; future instant becomes `SCHEDULED` |
| `customerLabel` | string | optional, <= 60 |
| `parts` | `PublicUploadPartRequest[]` | optional, 1..20; ordered parts for a combined single-job upload (2+ parts are converted and merged into one PDF) |

`PublicUploadPartRequest`: `{ filename, contentType, sizeBytes }` with the same per-field limits.

Allowed `contentType` values (normalized; `image/jpg` is treated as `image/jpeg`,
`application/x-rtf`/`text/rtf` are treated as `application/rtf`):

- `application/pdf`
- `image/jpeg`
- `image/png`
- `image/webp` (accepted by the backend; web/mobile clients normalize to JPEG before upload)
- `text/plain`
- `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (`.docx`)
- `application/msword` (legacy `.doc`)
- `application/vnd.oasis.opendocument.text` (`.odt`)
- `application/rtf` (`.rtf`)
- `application/vnd.openxmlformats-officedocument.presentationml.presentation` (`.pptx`)
- `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (`.xlsx`)

Unsupported types return `400` with a safe message.

`PublicUploadCreatedResponse`:

```json
{
  "jobId": "...",
  "uploadUrl": "https://...",
  "uploadToken": "...",
  "expiresInSeconds": 300,
  "uploads": [
    { "index": 0, "uploadUrl": "https://...", "expiresInSeconds": 300 },
    { "index": 1, "uploadUrl": "https://...", "expiresInSeconds": 300 }
  ]
}
```

For a single-file upload, `uploadUrl` is returned and `uploads` is null/omitted. For `parts`,
`uploads` contains one presigned URL per part in order and `uploadUrl` repeats the first part's
URL for backwards compatibility. Upload URLs are never logged and expire within five minutes.

### 8.3 POST `/api/v1/public/uploads/{jobId}/complete`

Requires `X-Upload-Token`. Reads the uploaded object, verifies its size, validates magic bytes, and
converts supported non-PDF types to PDF. PDFs are validated and images are normalized to one-page
PDFs. Office/text types (`.docx`, `.doc`, `.odt`, `.rtf`, `.pptx`, `.xlsx`, `.txt`) are converted
server-side with LibreOffice headless in an isolated temp directory per job: unique
`-env:UserInstallation=file:///tmp/lo-<uuid>`, flags `--headless --norestore --nologo
--nodefault --nofirststartwizard`, a ~30s timeout with hard kill, and guaranteed temp cleanup.
Corrupt, password-protected, or timed-out conversions return a safe `400` ("Document is corrupt,
password-protected, or could not be converted"). If LibreOffice is unavailable, `.txt` and `.docx`
fall back to text-only PDF rendering; `.doc`, `.odt`, `.rtf`, `.pptx`, and `.xlsx` return `400`
("Document conversion is temporarily unavailable for this file type").

The converted PDF replaces the raw object at the same `objectKey`; `PrintingJob.document.contentType`
becomes `application/pdf`, the sanitized filename is rewritten with a `.pdf` extension, and
`pageCount`, `checksumSha256`, and `sizeBytes` describe the stored PDF. The page count must be
`1..maxPagesPerJob`; pricing uses the exact PDF page count (and page range when present).

For a combined `parts` upload, `complete` validates each uploaded part, converts office/text parts
to PDF, merges all PDFs in the submitted order into one PDF, stores it at the job's `objectKey`,
deletes the raw part objects, unsets `uploadParts`, and charges one page count/price with one pickup
code. Any corrupt/unsupported/over-limit part fails the whole job.

Validation failures delete the raw object(s), mark the job `UPLOAD_FAILED`, and return `400` (for
example encrypted/corrupt PDF, wrong magic bytes, corrupt or password-protected office document,
page or size limit, or an invalid page range). The response is `PublicUploadCompleteResponse`:

```json
{
  "trackingToken": "...",
  "pickupCode": "123456",
  "expiresAt": "2026-12-17T16:00:00Z"
}
```

The pickup code is returned once. Repeating the call is idempotent and returns the same tracking
token, pickup code, and expiry.

### 8.4 GET `/api/v1/public/track/{trackingToken}`

Returns `PublicTrackingResponse`: `status`, `timeline`, `expiresAt`, `documentDeletedAt`,
`shopName`, `options`, `pageCount`, and payment state (`amountDueMinor`, `paymentMethod`,
`paymentStatus`, `paymentReference`, `paidAt`, `upiEnabled`, `cashEnabled`, `upiId`,
`upiPayeeName`). `upiId` is included only when UPI is enabled. Unknown tokens are `404`; expired
jobs report `EXPIRED`.

### 8.5 Public payment endpoints

All are anonymous and scoped by the tracking token; unknown tokens are `404`. Public mutations are
allowed only while the job is `QUEUED`, `SCHEDULED`, `PRINTING`, `PRINTED`, or `PRINT_FAILED`
(otherwise `409`). Disabled methods return `400`.

**POST `/api/v1/public/track/{trackingToken}/payment/method`**

Request `SelectPaymentMethodRequest`: `{ "method": "CASH" | "UPI" }` (required).

- No-op (`200`) when the job is already `PAID`.
- `CASH` sets `paymentMethod=CASH`, resets `PENDING_VERIFICATION` to `UNPAID`, and clears
  `paymentReference`; rejected `400` when cash is disabled.
- `UPI` sets `paymentMethod=UPI` and leaves status unchanged; rejected `400` when UPI is disabled.
- Returns `200 PublicTrackingResponse`. Records `PAYMENT_UPDATED` and `PAYMENT_METHOD` audit.

**POST `/api/v1/public/track/{trackingToken}/payment/upi-intent`**

Builds the UPI deep link server-side and ensures `paymentMethod=UPI` when not already paid.
Returns `200 UpiIntentResponse`:

```json
{
  "upiUri": "upi://pay?pa=shop%40okaxis&pn=Shop&am=40.00&cu=INR&tn=Order%2012345678",
  "amountMinor": 4000,
  "currency": "INR",
  "upiId": "shop@okaxis",
  "payeeName": "Shop"
}
```

`am` is computed from the authoritative job price, `cu=INR`, `pa`/`pn` come from shop settings,
and `tn` is a short note (`Order <first 8 job id chars>`, max 24 chars). Rejected `400` when UPI is
disabled.

**POST `/api/v1/public/track/{trackingToken}/payment/submitted`**

Request `UpiSubmittedRequest` (optional body): `{ "reference": "optional UTR/last 4 digits <= 64" }`.

- No-op when already `PAID`; rejected `400` when UPI is disabled.
- Sets `paymentMethod=UPI`, `paymentStatus=PENDING_VERIFICATION`, stores trimmed `reference` when
  non-blank, returns `200 PublicTrackingResponse`.
- Records `PAYMENT_UPDATED` and `PAYMENT_SUBMITTED` audit (audit metadata has only `jobId`).

### 8.6 DELETE `/api/v1/public/track/{trackingToken}/document`

Deletes the cloud object now and marks `document.cloudStatus=DELETED` / `document.deletedAt`.
`409` while the job is `PRINTING`. Idempotent once deleted. Returns `204`.

## 9. Errors

Error body (`ApiError`):

```json
{
  "timestamp": "2026-12-15T16:00:00Z",
  "status": 400,
  "code": "VALIDATION_FAILED",
  "message": "duplexDiscountPercent: must be between 0 and 50",
  "path": "/api/v1/shops/123/settings"
}
```

| Exception | HTTP | `code` |
| --- | --- | --- |
| `NotFoundException` | 404 | `NOT_FOUND` |
| `ConflictException` | 409 | `CONFLICT` |
| `ForbiddenException` | 403 | `FORBIDDEN` |
| `BadRequestException` | 400 | `BAD_REQUEST` |
| `UnauthorizedException` | 401 | `UNAUTHORIZED` |
| `MethodArgumentNotValidException` | 400 | `VALIDATION_FAILED` |
| `HandlerMethodValidationException` | 400 | `VALIDATION_FAILED` |
| `HttpMessageNotReadableException` | 400 | `BAD_REQUEST` ("Malformed request body") |
| `MethodArgumentTypeMismatchException` | 400 | `BAD_REQUEST` |
| Security `AuthenticationEntryPoint` | 401 | `UNAUTHORIZED` |
| Security `AccessDeniedHandler` | 403 | `FORBIDDEN` |
| Any other `Exception` | 500 | `INTERNAL_ERROR` (generic message, logged server-side) |

Authorization uses `403` (not `404`) for inaccessible or missing shops/devices to avoid leaking
existence.

## 10. CORS behavior

- Allowed origins come from `app.cors.allowed-origins` (comma separated).
- Allowed methods: `GET, POST, PATCH, PUT, DELETE, OPTIONS`.
- Allowed request headers: `Authorization, Content-Type, Idempotency-Key, X-Upload-Token, Last-Event-ID`.
- Credentials (cookies) are disabled.
- Preflight cache: 3600 seconds.
- `*` is allowed only outside the `prod` profile; under `prod` it fails startup.

## 11. Versioning and content

- API is versioned by URL prefix `/api/v1`.
- All successful JSON responses use DTO records; timestamps are ISO-8601 UTC instants.
- Enum values are serialized by name (for example `"SHOPKEEPER"`, `"OWNER"`, `"WINDOWS"`).
