# Phase 6 - Printing business core (jobs, claims, attempts, receipts)

> Status: Implemented / Verified.
> Date: 2026-12-15.
> Verified by: `cd backend && ./mvnw test` (141 tests, 0 failures).

## Goal

Implement the server-authoritative print queue for walk-in jobs: create a job, claim it from a
shop device, complete or fail the print, issue permanent receipts, reprint with new receipts, verify
pickup with a one-time code, and do all of it safely under concurrency. Document upload/cloud-delete
lifecycle and customer-QR flows remain outside this phase.

## Scope delivered

### Jobs

`printing_jobs` document:

- `id`, `shopId`, `status`, `createdAt`, `updatedAt`, `expiresAt`, `scheduledFor`,
  `idempotencyKey`, `source` (`WALK_IN` / `CUSTOMER_QR`), `customerLabel`.
- Embedded `options`: `copies` (1-100), `color` (`BW` / `COLOR`), `paperSize`, `duplex`,
  `pageRange` (for example `1-3,5`).
- Embedded `document`: `filenameSanitized`, `contentType`, `sizeBytes`, `pageCount`,
  `checksumSha256`, `objectKey`, `cloudStatus` (`NONE` / `UPLOADED` / `DELETED`), `deletedAt`.
- Embedded `claim`: `deviceId`, `attemptId`, `claimedAt`, `leaseExpiresAt`.
- `pickupCodeHash`, `pickupFailedCount`, `pickupLockedUntil`, `pickupVerifiedAt`,
  `trackingTokenHash`.
- `@Version` optimistic-lock field.

`JobStatus`:

```
CREATED, UPLOADING, UPLOAD_FAILED, SCHEDULED, QUEUED,
PRINTING, PRINT_FAILED, PRINTED, CANCELLED, EXPIRED
```

Allowed transitions are implemented once in `JobStatus.canTransitionTo`:

| From | To |
| --- | --- |
| `CREATED` | `UPLOADING`, `UPLOAD_FAILED`, `CANCELLED` |
| `UPLOADING` | `QUEUED`, `SCHEDULED`, `UPLOAD_FAILED`, `CANCELLED` |
| `UPLOAD_FAILED` | `UPLOADING`, `CANCELLED` |
| `SCHEDULED` | `QUEUED`, `CANCELLED`, `EXPIRED` |
| `QUEUED` | `PRINTING`, `CANCELLED`, `EXPIRED` |
| `PRINTING` | `PRINTED`, `PRINT_FAILED` |
| `PRINT_FAILED` | `QUEUED`, `CANCELLED`, `EXPIRED` |
| `PRINTED` | `EXPIRED` |
| `CANCELLED`, `EXPIRED` | terminal |

`JobStateService.transition(jobId, expectedFrom, to, ...)` is the only code path that changes a job
status. It performs a conditional `findAndModify` on `{_id, status: expectedFrom}`, sets
`updatedAt`, increments `version`, and returns `409 JOB_STATE_CONFLICT` when the conditional update
does not match. Claim, cancel, requeue, completion, failure and scheduler transitions all go through
it.

### Claim

`POST /api/v1/printing-jobs/{id}/claim`:

1. Check shop membership, device usability (`DeviceAccessService.requireUsable`), and
   `expiresAt > now`.
2. Atomically transition `QUEUED -> PRINTING` with a claim lease
   (`app.printing.claim-lease-minutes`, default 5) using `findAndModify`.
3. In the same `@Transactional` unit, insert an `ORIGINAL` `print_attempts` row with status
   `IN_PROGRESS` and `activeJobId = jobId`. If the insert fails, the claim rolls back.
4. Return `{jobId, attemptId, leaseExpiresAt}`. The loser of a race receives `409
   JOB_ALREADY_CLAIMED`.

`POST /api/v1/print-attempts/{id}/extend-lease` extends the lease for the same device up to a hard
limit of 30 minutes from `claimedAt`.

### Attempts

`print_attempts` document:

- `id`, `jobId`, `shopId`, `attemptNumber`, `type` (`ORIGINAL` / `REPRINT`), `deviceId`,
  `status` (`IN_PROGRESS` / `COMPLETED` / `FAILED` / `ABANDONED`), `printerLabel`, `startedAt`,
  `endedAt`, `failureReason`, `failureNote`, `idempotencyKey`.
- `activeJobId` equals `jobId` only while `IN_PROGRESS`, otherwise `null`.
- Unique partial index on `activeJobId` (one active attempt per job).
- Unique partial index on `{jobId, idempotencyKey}`.

`complete` (`POST /api/v1/print-attempts/{id}/complete`, owning device only,
`Idempotency-Key` required):

- Conditional `IN_PROGRESS -> COMPLETED`, clears `activeJobId`, sets `endedAt` and `printerLabel`.
- `ORIGINAL` attempt: job `PRINTING -> PRINTED`, claim cleared, receipt created.
- `REPRINT` attempt: job stays `PRINTED`, new receipt created.
- Repeating the call returns the same receipt (unique `receipts.printAttemptId`).

`fail` (`POST /api/v1/print-attempts/{id}/fail`, owning device only):

- Attempt becomes `FAILED`; no receipt is created.
- `ORIGINAL`: job `PRINTING -> PRINT_FAILED`, then `PRINT_FAILED -> QUEUED` when `requeue=true`.
- `REPRINT`: job stays `PRINTED`.

`reprints` (`POST /api/v1/printing-jobs/{id}/reprints`, `Idempotency-Key` required):

- Job must be `PRINTED` and not expired.
- Creates an `IN_PROGRESS` `REPRINT` attempt.
- A concurrent second reprint gets `409 REPRINT_ALREADY_IN_PROGRESS`; the same idempotency key
  returns the original attempt.
- The job never leaves `PRINTED` for a reprint.

### Receipts

`receipts` document:

- `id`, `receiptNumber` (`R-000123`), `shopId`, `jobId`, `printAttemptId` (unique),
  `originalReceiptId`, `type` (`ORIGINAL` / `REPRINT`), `pages`, `copies`, `color`, `duplex`,
  `amountMinor`, `currency` (`INR`), `issuedAt`.
- Number allocation uses `receipt_counters` via atomic `findAndModify $inc` upsert, scoped per shop.
- Unique `{shopId, receiptNumber}`; no update or delete endpoints.

Pricing:

```
pages  = pageRange ? count(unique selected pages) : pageCount
amount = pages * copies * (color ? colorRate : bwRate)
if duplex: amount = amount * (100 - duplexDiscountPercent) / 100
```

All money is `long` paise. Reprints use the same formula and reference the original receipt.

Receipt endpoints return `shopName` and, when the shop has a `upiId`, a URL-encoded
`upiUri = upi://pay?pa=...&pn=...&am=<rupees,2dp>&cu=INR&tn=<receiptNumber>`.

### Pickup code

- Created as a 6-digit `SecureRandom` value, returned **once** from walk-in creation.
- Stored only as `HMAC-SHA256(app.pickup.secret, jobId + ":" + code)`.
- `POST /api/v1/printing-jobs/{id}/verify-pickup` is member-only and compares in constant time via
  `MessageDigest.isEqual`.
- Five wrong codes lock pickup for 15 minutes (`409 PICKUP_LOCKED`). A successful verification
  sets `pickupVerifiedAt`.

### Schedulers

Two `@Scheduled` jobs run every 30 seconds and are multi-instance safe through conditional
`findAndModify`:

- **Lease reconciler:** `PRINTING` job with `claim.leaseExpiresAt <= now` -> attempt `ABANDONED`,
  job `PRINT_FAILED`, claim cleared. The shopkeeper decides whether to requeue.
- **Promoter:** `SCHEDULED` job with `scheduledFor <= now` -> `QUEUED`.

Scheduling is disabled in tests via `app.printing.scheduling-enabled=false`; tests invoke the
scheduler methods directly.

### Idempotency

- Walk-in creation requires `Idempotency-Key`; the unique partial index
  `{shopId, idempotencyKey}` makes a repeat return the original job (with no pickup code).
- Completion and reprint require `Idempotency-Key`; repeat completion returns the same receipt,
  repeat reprint with the same key returns the same attempt.

## Files

New packages:

- `backend/src/main/java/com/pulkit/tap2print/printing/` - jobs, state machine, claim, pickup,
  schedulers, index initializer, mapper, controller, DTOs.
- `backend/src/main/java/com/pulkit/tap2print/attempts/` - attempts, completion/failure transaction
  service, controller, DTOs.
- `backend/src/main/java/com/pulkit/tap2print/receipts/` - receipts, pricing, per-shop counters,
  controller, DTOs.

New/shared infrastructure:

- `common/MongoTransactionConfig.java` - `MongoTransactionManager`.
- `common/OpenApiConfig.java` - bearer scheme, `@Profile("dev")`.
- `common/RetryExecutor.java`, `common/RetryableOperationException.java` - retry MongoDB write races.
- `application-dev.yml` - springdoc enabled only for the `dev` profile.

Tests:

- `printing/JobStateMachineTest`, `ClaimConcurrencyTest`, `CompleteIdempotencyTest`,
  `ReprintTest`, `FailRequeueTest`, `LeaseExpiryTest`, `PickupCodeTest`,
  `IdempotentJobCreationTest`, `PrintingTestBase`.
- `receipts/ReceiptNumberTest`, `PricingTest`.
- `shops/ShopAuthorizationTest` extended with non-member checks for every printing endpoint.

## Data model / indexes

Created in code by `printing/PrintingIndexInitializer`:

`printing_jobs`:

- `{shopId, status, createdAt}`
- `{shopId, createdAt}`
- unique partial `{shopId, idempotencyKey}` where `idempotencyKey` is a string
- `{expiresAt}`
- `{status, scheduledFor}`
- `{status, claim.leaseExpiresAt}`

`print_attempts`:

- unique partial `{activeJobId}` where `activeJobId` is a string
- unique partial `{jobId, idempotencyKey}` where `idempotencyKey` is a string
- `{jobId}`

`receipts`:

- unique `{shopId, receiptNumber}`
- unique `{printAttemptId}`
- `{jobId, issuedAt}`
- `{shopId, issuedAt}`

`receipt_counters`: `_id` (shopId) plus `seq`.

## API

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| POST | `/api/v1/shops/{id}/printing-jobs` | active member | Walk-in, `Idempotency-Key` required, creates `QUEUED`, 24h expiry, pickup code once |
| GET | `/api/v1/shops/{id}/printing-jobs` | active member | `status=A,B`, `page`, `size`; `QUEUED`/`SCHEDULED` oldest first |
| GET | `/api/v1/printing-jobs/{id}` | job shop member | Job DTO |
| POST | `/api/v1/printing-jobs/{id}/cancel` | job shop member | `QUEUED`, `SCHEDULED`, `PRINT_FAILED` only |
| POST | `/api/v1/printing-jobs/{id}/requeue` | job shop member | `PRINT_FAILED -> QUEUED` |
| POST | `/api/v1/printing-jobs/{id}/claim` | member + usable device | `{deviceId}`; one winner |
| POST | `/api/v1/printing-jobs/{id}/verify-pickup` | job shop member | `{code}` |
| POST | `/api/v1/printing-jobs/{id}/reprints` | member + usable device | `{deviceId}` + `Idempotency-Key` |
| POST | `/api/v1/print-attempts/{id}/complete` | owning device | `Idempotency-Key`, returns receipt |
| POST | `/api/v1/print-attempts/{id}/fail` | owning device | `{reason, note?, requeue}` |
| POST | `/api/v1/print-attempts/{id}/extend-lease` | owning device | `{deviceId}`, max 30 min total |
| GET | `/api/v1/printing-jobs/{id}/receipts` | job shop member | Paginated, newest first |
| GET | `/api/v1/receipts/{id}` | receipt shop member | Includes `shopName` and `upiUri` |
| GET | `/api/v1/shops/{id}/receipts` | active member | `from`, `to`, `page`, `size` |

DTOs never expose `objectKey`, checksums/hashes, pickup code hashes, tracking-token hashes, or claim
device/attempt secrets.

## Decisions and assumptions

- Pickup HMAC message is `jobId + ":" + code` with the configured secret as key.
- Walk-in requests carry nested `options` and `document` metadata; upload/object keys are not part
  of this phase, so walk-in jobs are created directly in `QUEUED` with `cloudStatus=NONE`.
- Lease extension requires the claiming `deviceId` in the body because there is no device token yet.
- Concurrency is handled with conditional `findAndModify` plus bounded retries on
  `DataAccessException`; `DuplicateKeyException` is translated into a `409` where a race is
  expected.
- Receipt number gaps are acceptable if a transaction retries; numbers are never reused.
- The `PRINTED` state is terminal for reprints by design: reprints create new attempts/receipts but
  never move the job back to `QUEUED`/`PRINTING`.

## Tests and verification

| Test | Covers |
| --- | --- |
| `JobStateMachineTest` | All 100 `from -> to` status pairs against `canTransitionTo` |
| `ClaimConcurrencyTest` | 20 parallel claims: one 200, nineteen 409, exactly one attempt row |
| `CompleteIdempotencyTest` | 10 parallel completions: all return the same receipt, one receipt row |
| `ReprintTest` | One of two concurrent reprints wins; reprint receipt references original; job stays `PRINTED` |
| `FailRequeueTest` | Fail/requeue/fail/requeue/claim/complete flow; no receipt before completion |
| `LeaseExpiryTest` | Expired lease -> attempt `ABANDONED`, job `PRINT_FAILED`, requeue works; due `SCHEDULED` promoted |
| `ReceiptNumberTest` | 50 parallel allocations are unique and match `R-\d{6}` |
| `PricingTest` | Page ranges, overlapping ranges, BW/color rates, copies, duplex discount, invalid ranges |
| `PickupCodeTest` | Wrong codes, fifth failure locks, correct code rejected while locked, success after lock expiry |
| `IdempotentJobCreationTest` | Same key returns original job, pickup code only once, different key creates a new job |
| `ShopAuthorizationTest` | Non-members rejected by every printing endpoint |

`./mvnw test`: **141 tests, 0 failures, 0 errors, 0 skipped**.

## Follow-ups

- Document upload, private S3 storage, encrypted local copies, and 24-hour deletion (roadmap Part B
  as originally named).
- Customer-QR job creation and `CUSTOMER_QR` source flow.
- Device authentication token to remove the need to send `deviceId` in request bodies.
- Job expiry scheduler for `QUEUED`/`SCHEDULED`/`PRINTED` stale jobs, and cleanup of expired
  documents.
- Receipt listing filters by type/date and printable receipt rendering are future work.
