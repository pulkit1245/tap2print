# Tap2Print Backend

Spring Boot 4 / Java 21 / MongoDB 7 (single-node replica set). Package-by-feature under
`com.pulkit.tap2print`.

## Run

```bash
cd backend
./mvnw test                 # Testcontainers starts mongo:7 with a replica set
./mvnw spring-boot:run      # uses MONGODB_URI or localhost:27017/tap2print?replicaSet=rs0
```

OpenAPI/Swagger UI are enabled **only** in the `dev` profile:

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
# http://localhost:8080/swagger-ui.html
# http://localhost:8080/v3/api-docs
```

Environment variables: `MONGODB_URI`, `JWT_SECRET` (>= 32 bytes), `PICKUP_SECRET`,
`CORS_ALLOWED_ORIGINS`.

## Printing domain

Job status changes only through `JobStateService.transition(...)`, which performs a conditional
`findAndModify` on `{_id, status: expectedFrom}` and bumps `version`. Allowed transitions:

```
CREATED -> UPLOADING | UPLOAD_FAILED | CANCELLED
UPLOADING -> QUEUED | SCHEDULED | UPLOAD_FAILED | CANCELLED
UPLOAD_FAILED -> UPLOADING | CANCELLED
SCHEDULED -> QUEUED | CANCELLED | EXPIRED
QUEUED -> PRINTING | CANCELLED | EXPIRED
PRINTING -> PRINTED | PRINT_FAILED
PRINT_FAILED -> QUEUED | CANCELLED | EXPIRED
PRINTED -> EXPIRED
CANCELLED, EXPIRED -> (terminal)
```

`Idempotency-Key` is required for walk-in creation, attempt completion and reprints. Request
bodies never contain server secrets; responses never expose `objectKey`, checksums/hashes or claim
device details.

## Endpoints

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| POST | `/api/v1/shops/{id}/printing-jobs` | active member | Walk-in job, `Idempotency-Key` required, creates `QUEUED`, 24h expiry, returns 6-digit pickup code once |
| GET | `/api/v1/shops/{id}/printing-jobs?status=A,B&page=&size=` | active member | `QUEUED`/`SCHEDULED` oldest first, other statuses newest first |
| GET | `/api/v1/printing-jobs/{id}` | job shop member | Job DTO |
| POST | `/api/v1/printing-jobs/{id}/cancel` | job shop member | Only `QUEUED`, `SCHEDULED`, `PRINT_FAILED` |
| POST | `/api/v1/printing-jobs/{id}/requeue` | job shop member | `PRINT_FAILED -> QUEUED` |
| POST | `/api/v1/printing-jobs/{id}/claim` | job shop member + usable device | `{deviceId}`; one winner `QUEUED -> PRINTING`, creates ORIGINAL attempt |
| POST | `/api/v1/printing-jobs/{id}/verify-pickup` | job shop member | `{code}`; 5 failures lock pickup for 15 min |
| POST | `/api/v1/printing-jobs/{id}/reprints` | job shop member + usable device | `{deviceId}` + `Idempotency-Key`; job must be `PRINTED`; creates REPRINT attempt |
| GET | `/api/v1/printing-jobs/{id}/receipts?page=&size=` | job shop member | Receipts newest first |
| POST | `/api/v1/print-attempts/{id}/complete` | owning device | `Idempotency-Key`; returns receipt, repeat returns same receipt |
| POST | `/api/v1/print-attempts/{id}/fail` | owning device | `{reason, note?, requeue}`; no receipt |
| POST | `/api/v1/print-attempts/{id}/extend-lease` | owning device | `{deviceId}`; total lease capped at 30 min |
| GET | `/api/v1/receipts/{id}` | receipt shop member | Includes shop name and `upiUri` when configured |
| GET | `/api/v1/shops/{id}/receipts?from=&to=&page=&size=` | active member | Filter by `issuedAt`, newest first |

All existing auth, user, shop and device endpoints remain unchanged.

Job and receipt responses include `documentDeletedAt` (read from the job at response time, so
receipts stay immutable but still prove deletion).

## Storage and concurrency

- `printing_jobs`: `{shopId,status,createdAt}`, `{shopId,createdAt}`, unique partial
  `{shopId,idempotencyKey}`, `{expiresAt}`, `{status,scheduledFor}`, `{status,claim.leaseExpiresAt}`.
- `print_attempts`: unique partial `{activeJobId}`, unique partial `{jobId,idempotencyKey}`,
  `{jobId}`.
- `receipts`: unique `{shopId,receiptNumber}`, unique `{printAttemptId}`, `{jobId,issuedAt}`,
  `{shopId,issuedAt}`.
- Receipt numbers come from `receipt_counters` via `findAndModify $inc` upsert (`R-000001`).
- Schedulers run every 30s and are multi-instance safe via conditional `findAndModify`:
  expired lease -> attempt `ABANDONED`, job `PRINT_FAILED`, claim cleared; due `SCHEDULED` ->
  `QUEUED`.
- `cleanup_tasks`: unique `{resourceType,resourceId}` and `{status,dueAt,lockedUntil}`. The
  retention sweep enqueues expired jobs and stuck uploads, locks a task for 2 minutes with
  `findAndModify`, deletes the object, sets `document.deletedAt`, and moves expired jobs to
  `EXPIRED` (never while `PRINTING` with a valid lease). Failures retry with exponential backoff
  up to 10 attempts, then `FAILED` + ERROR log.
- `shop_events`: unique `{shopId,seq}` and 48h TTL on `createdAt`; sequence comes from
  `shop_event_counters`. Events are written in the job-state transaction and broadcast after
  commit. `audit_events` indexes `{shopId,timestamp}`, `{eventType,timestamp}`,
  `{actorId,timestamp}`, `{deviceId,timestamp}`.

## Tests

`./mvnw test` runs all suites, including `JobStateMachineTest`, `ClaimConcurrencyTest`,
`CompleteIdempotencyTest`, `ReprintTest`, `FailRequeueTest`, `LeaseExpiryTest`,
`ReceiptNumberTest`, `PricingTest`, `PickupCodeTest`, `IdempotentJobCreationTest`,
`RetentionTest`, `CleanupConcurrencyTest`, `EventStreamTest`, `MinioRetentionFlowTest`, and the
printing endpoints inside `ShopAuthorizationTest`.

## Assumptions and limitations

- Pickup hash is `HMAC-SHA256(app.pickup.secret, jobId + ":" + code)`; only the hash is stored.
- Lease extension requires the claiming `deviceId` in the body because there is no device token yet.
- Simple `org.springframework.dao.DataAccessException` retries absorb MongoDB write races.
- The cleanup worker uses an adjustable `Clock` in tests. The MinIO end-to-end test covers
  create QR -> upload -> queue -> download -> expiry -> object gone.
