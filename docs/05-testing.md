# Testing and Verification

> Status: Implemented / Verified. Last verified 2026-12-19.
> Command: `cd backend && ./mvnw test`
> Result: **195 tests, 0 failures, 0 errors, 2 skipped** (LibreOffice-dependent cases skip when
> `soffice` is absent).
> Client commands: `cd packages/shared && npm test` (**46 tests**), `cd web && npm test`
> (**19 tests**), `cd mobile && npm test` (**22 tests**), plus `npm run typecheck` in all three
> packages and `cd web && npm run build`.

## 1. Strategy

The project favors full-stack integration tests for features. Pure unit tests are used where a
component is self-contained (the job state machine and pricing). Each integration test:

1. Starts against a real MongoDB container.
2. Loads the real Spring application context (security filters, services, repositories).
3. Drives HTTP through `MockMvc`.
4. Uses the real `GlobalExceptionHandler` and `SecurityConfig`.

This verifies wiring, security, persistence, indexes, and serialization together, which matches the
project rule that every task ships integration tests.

## 2. Test infrastructure

### 2.1 `MongoTestBase`

`backend/src/test/java/com/pulkit/tap2print/MongoTestBase.java`

- `@SpringBootTest` + `@AutoConfigureMockMvc`.
- Statically starts `MongoDBContainer(DockerImageName.parse("mongo:7")).withReplicaSet()` once per
  test JVM; the container is shared across test classes.
- `@DynamicPropertySource` overrides **`spring.mongodb.uri`** with
  `MONGO.getReplicaSetUrl("tap2print")`.
- `@BeforeEach` removes all documents from non-`system.*` collections (indexes stay intact) and
  resets the clock to `Instant.now()`.
- Exposes helpers: `registerUser(email, role)`, `bearer(response)`, `json(object)`, and injected
  `MockMvc`, `ObjectMapper` (Jackson 3), `MongoTemplate`, `UserRepository`, `Clock`.

All integration test classes extend `MongoTestBase`, including `Tap2printApplicationTests`.

### 2.2 Time control

- `support/MutableClock.java` - a `Clock` whose `Instant` can be set or advanced.
- `support/TestClockConfig.java` - a `@TestConfiguration` supplying a `@Primary Clock` that is a
  `MutableClock`.
- Tests that need expiry behavior add `@Import(TestClockConfig.class)` and call
  `((MutableClock) clock).advance(Duration...)`.
- `JwtService.parse` uses the injected clock, so expiry is tested without sleeping.

### 2.3 Jackson 3 and Testcontainers 2

- Tests import `tools.jackson.databind.ObjectMapper` (Boot 4 / Jackson 3).
- Testcontainers 2.0.5 uses the `org.testcontainers.mongodb.MongoDBContainer` API with
  `withReplicaSet()`.

### 2.4 Legacy scaffolding files

`TestcontainersConfiguration` and `TestTap2printApplication` remain from the initial scaffold. They
are not used by the current test suite; `MongoTestBase` replaces that role. Do not delete them
without a reason, but do not treat them as the active setup.

## 3. Test matrix

### 3.1 `AuthIntegrationTest` - 8 tests

File: `backend/src/test/java/com/pulkit/tap2print/auth/AuthIntegrationTest.java`

| Test | Verifies |
| --- | --- |
| `registerReturns201WithTokens` | 201, access+refresh tokens present, `Bearer`, email lowercased, role echoed |
| `duplicateEmailReturns409` | Duplicate registration -> 409 |
| `shortPasswordReturns400` | Password shorter than 8 -> 400 |
| `wrongPasswordReturns401` | Wrong credentials -> 401 |
| `missingTokenReturns401` | Protected route without token -> 401 with `UNAUTHORIZED` code |
| `tamperedTokenReturns401` | Modified JWT signature -> 401 |
| `expiredTokenReturns401` | Clock advanced 16 min -> access token rejected |
| `disabledUserCannotLogin` | `DISABLED` user -> 401 |

### 3.2 `RefreshTokenIntegrationTest` - 5 tests

File: `backend/src/test/java/com/pulkit/tap2print/auth/RefreshTokenIntegrationTest.java`

| Test | Verifies |
| --- | --- |
| `rotationReturnsFreshTokens` | Refresh returns a different, non-blank refresh token |
| `oldTokenIsRejectedAfterRotation` | Rotated-out token -> 401 |
| `reusingRevokedTokenRevokesWholeFamily` | Reuse -> 401, and the replacement token is also revoked |
| `expiredRefreshTokenIsRejected` | Clock advanced 31 days -> 401 |
| `logoutRevokesFamily` | Logout 204 then refresh -> 401 |

### 3.3 `ShopAuthorizationTest` - 6 tests

File: `backend/src/test/java/com/pulkit/tap2print/shops/ShopAuthorizationTest.java`

| Test | Verifies |
| --- | --- |
| `customerCannotCreateShop` | `CUSTOMER` -> 403 on create |
| `nonMemberCannotReadShop` | Non-member -> 403 on read |
| `staffCannotChangeSettings` | `STAFF` -> 403 on PATCH settings |
| `lastOwnerCannotBeRemoved` | Removing the only owner -> 400 |
| `invalidSettingsAreRejected` | `duplexDiscountPercent=60`, `maxFileSizeMb=51` -> 400 |
| `ownerCanAddStaffAndRemoveThem` | Add -> 201 `STAFF`; remove -> 204; removed staff read -> 403 |

### 3.4 `DeviceIntegrationTest` - 5 tests

File: `backend/src/test/java/com/pulkit/tap2print/devices/DeviceIntegrationTest.java`

| Test | Verifies |
| --- | --- |
| `registerAndListDevices` | Register 201, list contains device, `revokedAt` null |
| `heartbeatUpdatesLastSeen` | Clock advanced 5 min; heartbeat updates `lastSeenAt` |
| `revokedDeviceIsRejected` | Revoke 204; heartbeat -> 403 |
| `crossShopDeviceAccessIsRejected` | Other shop owner revoke/heartbeat -> 403 |
| `nonMemberCannotRegisterDevice` | Non-member register -> 403 |

### 3.5 Context test - 1 test

`Tap2printApplicationTests.contextLoads` - full application context starts against MongoDB.

### 3.6 Printing state machine and pricing (unit)

| Test | Verifies |
| --- | --- |
| `JobStateMachineTest` | All 100 `from -> to` status pairs match `JobStatus.canTransitionTo` |
| `PricingTest` | Page count/range, overlapping ranges, invalid ranges, BW/color, copies, duplex discount |

### 3.7 Printing integration and concurrency (13 tests)

| Test | Verifies |
| --- | --- |
| `ClaimConcurrencyTest` | 20 parallel claims: one 200, nineteen 409, exactly one attempt row |
| `CompleteIdempotencyTest` | 10 parallel completions return one receipt; one receipt row |
| `ReprintTest` | Concurrent reprints: one 201/one 409; reprint receipt references original; job stays `PRINTED` |
| `FailRequeueTest` | Fail/requeue/fail/requeue/claim/complete; no receipt until completion |
| `LeaseExpiryTest` | Expired lease -> attempt `ABANDONED`, job `PRINT_FAILED`, requeue works; due `SCHEDULED` promoted |
| `PickupCodeTest` | 6-digit code, four wrong 400s, fifth 409 lock, correct rejected while locked, success after expiry |
| `IdempotentJobCreationTest` | Same key -> same job and pickup code only once; different key -> new job |
| `ReceiptNumberTest` | 50 parallel allocations are unique and match `R-\d{6}` |
| `ShopAuthorizationTest` (extended) | Non-members rejected by every printing endpoint |

`PrintingTestBase` adds shop/device/job/claim/complete HTTP helpers on top of `MongoTestBase`.
All integration tests run with scheduling disabled (`app.printing.scheduling-enabled=false`) so
scheduler methods are invoked directly and deterministically.

### 3.8 Retention, audit, and realtime (7 tests)

| Test | Verifies |
| --- | --- |
| `RetentionTest` | Expiry waits for the sweep; object and `deletedAt` set, job `EXPIRED`; `PRINTING` under a valid lease is deferred; failed deletion retries with backoff; job/receipt `documentDeletedAt` is current |
| `CleanupConcurrencyTest` | Two workers racing: exactly one claims and deletes, one task row, one deletion |
| `EventStreamTest` | REST replay after `seq`, strictly increasing unique sequence, no duplicates, REST job list recovery, claim/complete/device-revoke events, JWT-protected SSE replay |
| `MinioRetentionFlowTest` | Real MinIO: create QR -> public upload -> queue -> presigned download -> expiry -> object is gone (404) |

`MinioRetentionFlowTest` starts a MongoDB 7 replica set and MinIO container and uses the real
`S3StorageService`; the other retention test uses the in-memory storage implementation.

### 3.9 Public uploads, conversion, and payments (20 tests)

Files: `DocumentUploadTest.java`, `LibreOfficeConversionTest.java`, `PaymentFlowTest.java`

`DocumentUploadTest` (11):

| Test | Verifies |
| --- | --- |
| `jpegImageIsConvertedToPdf` | JPEG upload completes; stored artifact is a PDF with 1 page and matching checksum/size |
| `pngImageIsConvertedToPdf` | PNG upload completes and becomes a one-page PDF |
| `textFileIsConvertedToPdf` | `text/plain` becomes a PDF with at least one page |
| `docxFileIsConvertedToPdf` | DOCX becomes a PDF (LibreOffice when present, text fallback otherwise) |
| `legacyDocIsAcceptedAtInitiateAndCorruptPayloadIsRejected` | Legacy `.doc` is accepted at initiate; corrupt payload fails safely and is cleaned up |
| `unsupportedTypeIsRejectedAtInitiate` | `application/zip` is rejected |
| `spoofedPdfMagicBytesAreRejectedAndObjectDeleted` | PDF content type with PNG bytes fails and the raw object is deleted |
| `spoofedDocxPayloadIsRejectedAndObjectDeleted` | DOCX content type with non-DOCX bytes fails and is cleaned up |
| `declaredSizeOverShopLimitIsRejected` | Declared size over `maxFileSizeMb` returns `400` |
| `convertedDocumentOverPageLimitIsRejectedAndObjectDeleted` | Converted text over `maxPagesPerJob` fails, job `UPLOAD_FAILED`, object deleted |
| `singlePdfUploadRemainsBackwardsCompatible` | Existing single-PDF flow keeps the original bytes and page count |

`LibreOfficeConversionTest` (5, LibreOffice-dependent cases skip gracefully when `soffice` is absent):

| Test | Verifies |
| --- | --- |
| `combinedUploadMergesPdfAndImageIntoOneJob` | Multi-part PDF + image upload merges into one PDF with one page count/price/pickup code |
| `combinedUploadConvertsOfficeDocumentAndMergesInOrder` | DOCX/office part is converted server-side and merged in submitted order |
| `docxSingleUploadUsesServerConversionAndExactPageCount` | Single DOCX uses server conversion and exact PDF page count |
| `corruptRtfIsRejectedGracefullyAndObjectDeleted` | Corrupt RTF fails with a safe `400` and cleans up objects |
| `validRtfWithoutLibreOfficeFailsGracefully` | Missing LibreOffice yields a safe `400` for RTF (no text fallback) |

`PaymentFlowTest` (4):

| Test | Verifies |
| --- | --- |
| `customerSelectsCashOrUpiAndShopkeeperMarksPaid` | Tracking exposes safe payment fields; cash selection, server UPI intent (`am=4.00`, `cu=INR`, VPA, payee), "I have paid" -> `PENDING_VERIFICATION`, shop mark-paid, no-op after `PAID`, reset, and `PAYMENT_UPDATED`/audit events |
| `shopkeeperCanMarkCashPaidAndReceiptReflectsLiveStatus` | Receipt `upiUri` and live payment overlay: `UNPAID` -> `PENDING_VERIFICATION` -> `PAID` with method/reference/`paidAt` |
| `disabledMethodsAreRejectedAndSettingsValidateVpa` | Invalid VPA `400`; disabled cash/UPI expose no `upiId` and reject public method/intent/submitted with `400` |
| `nonMemberCannotChangePaymentState` | Outsider gets `403` on mark-paid and reset |

`UploadFlowTest` continues to cover the original single-PDF happy path, size mismatch cleanup,
wrong upload token, idempotent completion, and scheduling. Its unsupported-type case uses
`application/zip` because `text/plain` is now supported.

### 3.10 Shared and web unit tests

| Command | Result |
| --- | --- |
| `cd packages/shared && npm run typecheck` | passed |
| `cd packages/shared && npm test` | 45 tests, 0 failures (8 files); `test/uploads.test.ts` covers type resolution, legacy `.doc`, and mergeability |
| `cd web && npm run typecheck` | passed |
| `cd web && npm run lint` | passed |
| `cd web && npm test` | 13 tests, 0 failures (5 files); `src/lib/uploads.test.ts` covers multi-PDF and PDF+image merging; `src/pages/customer/ShopQrPage.test.tsx` covers add/reorder/remove and separate-job batch upload |

Playwright E2E was not re-run in this change; the existing customer flow now also asserts
`total-pages`, and its selectors remain compatible (`#pdf-input`, `#copies`, `price-total`,
"Upload and continue", tracking route).

## 4. Requirement traceability

| Requirement | Covered by |
| --- | --- |
| Register 201, duplicate 409, short password 400, wrong password 401, missing/tampered/expired token 401, disabled login | `AuthIntegrationTest` |
| Refresh rotation, old token rejected, reuse revokes family, expired rejected, logout revokes | `RefreshTokenIntegrationTest` |
| Customer cannot create, non-member cannot read, STAFF cannot change settings, last owner protected, validation 400 | `ShopAuthorizationTest` |
| Device register/list/heartbeat/revoke, revoked rejected, cross-shop rejected | `DeviceIntegrationTest` |
| Job status machine, claim race, completion idempotency, reprint race, fail/requeue, lease expiry | `JobStateMachineTest`, `ClaimConcurrencyTest`, `CompleteIdempotencyTest`, `ReprintTest`, `FailRequeueTest`, `LeaseExpiryTest` |
| Pickup code, idempotent creation, receipt numbering, pricing, receipt totals | `PickupCodeTest`, `IdempotentJobCreationTest`, `ReceiptNumberTest`, `PricingTest` |
| Non-member denied on every printing endpoint | `ShopAuthorizationTest` (extended) |
| Expired/stuck document deletion, locking, backoff, and deletion proof | `RetentionTest`, `CleanupConcurrencyTest`, `MinioRetentionFlowTest` |
| Realtime replay and transactional events | `EventStreamTest` |
| Multi-type public uploads, magic-byte spoofing, size/page limits, legacy `.doc`, PDF compatibility | `DocumentUploadTest`, `UploadFlowTest` |
| Multi-file PDF/image merging and web batch flows | `web/src/lib/uploads.test.ts`, `web/src/pages/customer/ShopQrPage.test.tsx`, `packages/shared/test/uploads.test.ts` |
| Mongo 7 replica-set Testcontainers base for all integration tests | `MongoTestBase` |

## 5. How to run

```bash
cd backend
./mvnw test
```

Prerequisites:

- Docker running (Testcontainers starts `mongo:7`).
- A JDK. The project targets Java 21. Verification succeeded with JDK 21 and the default PATH JDK 23;
  both compile with `java.version=21`.
- First run pulls the `mongo:7` image (large; allow time).

Focused runs:

```bash
./mvnw -Dtest=AuthIntegrationTest test
./mvnw -Dtest=ShopAuthorizationTest test
```

Latest observed run (2026-12-16):

```
AuthIntegrationTest            8 tests, 0 failures
RefreshTokenIntegrationTest    5 tests, 0 failures
ShopAuthorizationTest          7 tests, 0 failures
DeviceIntegrationTest          5 tests, 0 failures
Tap2printApplicationTests      1 test,  0 failures
JobStateMachineTest          100 tests, 0 failures
PricingTest                    6 tests, 0 failures
ClaimConcurrencyTest           1 test,  0 failures
CleanupConcurrencyTest         1 test,  0 failures
CompleteIdempotencyTest        1 test,  0 failures
ReprintTest                    1 test,  0 failures
FailRequeueTest                1 test,  0 failures
LeaseExpiryTest                2 tests, 0 failures
PickupCodeTest                 1 test,  0 failures
IdempotentJobCreationTest      1 test,  0 failures
ReceiptNumberTest              1 test,  0 failures
DocumentUploadTest            11 tests, 0 failures
PaymentFlowTest                4 tests, 0 failures
LibreOfficeConversionTest      5 tests, 0 failures, 2 skipped (no soffice on host)
Other public/retention/event tests  (see surefire reports)
Total                        195 tests, 0 failures, 2 skipped
```

Client runs:

```
packages/shared: 46 tests, 0 failures (8 files)
web:             19 tests, 0 failures (6 files)
mobile:          22 tests, 0 failures (5 files)
```

## 6. Verification gaps / future test work

- No unit tests for `JwtService`, `RefreshTokenService`, or mapping logic in isolation; behavior is
  covered indirectly through integration tests.
- No concurrency tests for refresh rotation or optimistic locking.
- No tests for CORS preflight or the prod wildcard guard.
- No tests for malformed JSON / invalid enum values (handled in code but not asserted).
- No tests for the TTL index actually deleting documents over time.
- No performance or load tests.
- No security penetration tests.
- The Phase 9 Playwright multi-file/batch E2E path was not run; only the existing single-PDF
  customer flow selectors were kept compatible.
- LibreOffice-installed conversion tests (`.docx`/`.doc`/`.odt`/`.rtf`/`.pptx`/`.xlsx`) are skipped
  on hosts without `soffice`; run them in the `backend/Dockerfile` image or with LibreOffice
  installed. TXT/DOCX fallback, combined PDF+image merge, corrupt-RTF rejection, and missing-
  LibreOffice error paths still run.

These gaps are acceptable for Part A but should be closed as the project grows.
