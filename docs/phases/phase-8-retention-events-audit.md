# Phase 8 - 24h Retention, Audit, and Realtime Events

> Status: Implemented / Verified
> Date: 2026-12-16

## Goal

Prove that uploaded documents disappear 24 hours after upload, record safe audit events for
sensitive actions, and push per-shop realtime hints without making events authoritative.

## Scope delivered

- Durable `cleanup_tasks` queue with per-job uniqueness, two-minute locks, exponential backoff,
  ten-attempt cap, and ERROR logging on permanent failure.
- Expiry sweep for `expiresAt <= now && document.cloudStatus != DELETED`; stuck-upload sweep for
  jobs stuck in `CREATED`/`UPLOADING` for more than one hour.
- Object deletion, `document.cloudStatus=DELETED`, `document.deletedAt`, job `EXPIRED` (or
  `UPLOAD_FAILED` for stuck uploads). A `PRINTING` job with a valid lease is deferred.
- `documentDeletedAt` added to job and receipt responses, read from the job at response time.
- `audit_events` for claim, complete, fail, reprint, delete-now, device revoke, and QR creation.
- `shop_events` + `shop_event_counters`, unique per-shop `seq`, 48h TTL, transactional writes,
  after-commit broadcast, REST replay, and SSE streaming with `Last-Event-ID` and heartbeat.

## Implementation detail

- `RetentionService` runs every minute (disabled in tests) and calls `processNext()` in a loop.
  `findAndModify` claims one `PENDING` task by setting `lockedUntil = now + 2 min` and incrementing
  `attempts`. Deferrals decrement `attempts` and move `dueAt` past the lease.
- `RetentionTxService` marks the job and task in one MongoDB transaction and records `JOB_EXPIRED`
  or `JOB_FAILED` in the same transaction.
- `JobStateService.transition(...)` is transactional and records the matching shop event through
  `ShopEventService`; `JobCreationTxService` does the same for job inserts.
- `InMemoryEventBroadcaster` is intentionally simple. A Redis implementation can replace it later
  because events are hints only; REST lists rebuild authoritative state.
- `ShopEventStreamService` subscribes before replaying to avoid a gap, buffers live events during
  replay, deduplicates by `seq`, and removes emitters on completion/timeout/error.

## Files

- `backend/src/main/java/com/pulkit/tap2print/retention/*`
- `backend/src/main/java/com/pulkit/tap2print/audit/*`
- `backend/src/main/java/com/pulkit/tap2print/events/*`
- `backend/src/main/java/com/pulkit/tap2print/printing/JobCreationTxService.java`
- `backend/src/main/java/com/pulkit/tap2print/printing/JobStateService.java`
- `backend/src/main/java/com/pulkit/tap2print/printing/PrintingJobMapper.java`
- `backend/src/main/java/com/pulkit/tap2print/receipts/ReceiptService.java`
- `backend/src/test/java/com/pulkit/tap2print/retention/*`
- `backend/src/test/java/com/pulkit/tap2print/events/EventStreamTest.java`
- `README.md`

## Data model / indexes

- `cleanup_tasks`: unique `{resourceType,resourceId}`, `{status,dueAt,lockedUntil}`.
- `audit_events`: `{shopId,timestamp}`, `{eventType,timestamp}`, `{actorId,timestamp}`,
  `{deviceId,timestamp}`.
- `shop_events`: unique `{shopId,seq}`, TTL 48h on `createdAt`.
- `shop_event_counters`: `_id = shopId`, `seq`.

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/shops/{id}/events?since={seq}` | Up to 200 events after `seq` |
| GET | `/api/v1/shops/{id}/events/stream` | SSE replay + live, `Last-Event-ID`, heartbeat |

## Decisions and assumptions

- `cleanup_tasks` keep `DONE`/`FAILED` rows as deletion evidence and diagnostics.
- `lastError` stores only an exception simple name, never a message that could contain object keys,
  filenames, or URLs.
- A cleanup task defers without consuming an attempt when the job is printing under a valid lease.
- Events are hints; clients must use the REST job list to rebuild state after reconnecting.

## Tests and verification

- `RetentionTest`: expiry waits for the sweep, object/document deletion, valid-lease deferral,
  retry with backoff, job/receipt deletion proof.
- `CleanupConcurrencyTest`: two workers never take the same task; exactly one deletion.
- `EventStreamTest`: replay after `seq`, no duplicates, REST recovery, lifecycle events, JWT SSE.
- `MinioRetentionFlowTest`: real MinIO end-to-end create QR -> upload -> queue -> download ->
  expiry -> object gone (404).
- `./mvnw clean test`: 175 tests, 0 failures, 0 errors, 0 skipped.

## Follow-ups

- Encrypted local copies on shop devices.
- Move the broadcaster to Redis when more than one app instance is deployed.
