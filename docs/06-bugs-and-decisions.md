# Bugs, Fixes, Decisions, and Assumptions

> Status: Implemented / Verified where fixes are claimed. Last verified 2026-12-15.
> This document records non-obvious issues and the reasoning behind design choices. Add an entry
> whenever you fix a bug or make an architectural decision.

---

## Part 1 - Bugs encountered and resolved

### BUG-001 - Maven wrapper could not start

- **Symptom:** `./mvnw` failed with `cannot read distributionUrl property in
  ./.mvn/wrapper/maven-wrapper.properties`.
- **Cause:** `backend/.mvn/wrapper/maven-wrapper.properties` was absent (the wrapper jar is
  gitignored, but the properties file is normally committed).
- **Fix:** Added `.mvn/wrapper/maven-wrapper.properties` with
  `distributionUrl=https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip`.
- **Files:** `backend/.mvn/wrapper/maven-wrapper.properties`
- **Rule learned:** `./mvnw test` is the contract; keep the wrapper runnable.

### BUG-002 - System Maven pointed at the wrong architecture (environment)

- **Symptom:** `/usr/local/bin/mvn` failed with `Bad CPU type in executable` because its `JAVA_HOME`
  referenced an x86 JDK on Apple Silicon.
- **Cause:** Machine-level Maven configuration, not application code.
- **Fix / workaround:** Run the wrapper with an arm64 JDK (`JAVA_HOME=.../jbr-21.0.11/...`) or with
  the default PATH JDK (23). Both compile/run with `java.version=21`.
- **Note:** This is environment-specific; it is not a repository defect. Recorded so future agents
  do not chase it.

### BUG-003 - Spring Boot 4 ignored the MongoDB connection URI

- **Symptom:** Integration tests started a MongoDB container, but the app connected to
  `localhost:27017` and timed out. `@DynamicPropertySource` appeared to do nothing.
- **Cause:** In Spring Boot 4, driver-level Mongo connection settings moved from
  `spring.data.mongodb.*` to `spring.mongodb.*`. `spring.data.mongodb.*` now only holds Spring Data
  options such as `auto-index-creation`. The old `spring.data.mongodb.uri` was silently ignored and
  Boot fell back to `localhost:27017`.
- **Diagnosis:** Confirmed by inspecting
  `org.springframework.boot.mongodb.autoconfigure.MongoProperties`, whose
  `@ConfigurationProperties` prefix is `spring.mongodb`, and by observing that the dynamic property
  supplier was never queried.
- **Fix:** Use `spring.mongodb.uri` in `application.yml` and in `MongoTestBase`'s
  `@DynamicPropertySource`.
- **Files:** `backend/src/main/resources/application.yml`,
  `backend/src/test/java/com/pulkit/tap2print/MongoTestBase.java`
- **Rule learned:** On Boot 4, connection config is `spring.mongodb.*`; data-layer config is
  `spring.data.mongodb.*`.

### BUG-004 - Duplicate user status field in the scaffold

- **Symptom:** `User` had both `status` and `userStatus`; only `status` was used by `AuthService`.
- **Risk:** Confusing persistence and partial updates.
- **Fix:** Removed `userStatus`; `status` (of type `UserStatus`) is the single source of truth.
- **Files:** `backend/src/main/java/com/pulkit/tap2print/users/User.java`

### BUG-005 - JWT filter could run twice

- **Symptom:** `JwtAuthFilter` is a `@Component` and was also added with
  `addFilterBefore(...)` in the security chain, so Spring Boot's servlet auto-registration could run
  it outside the security chain as well.
- **Fix:** Registered `FilterRegistrationBean<JwtAuthFilter>` with `setEnabled(false)`.
- **Files:** `backend/src/main/java/com/pulkit/tap2print/common/SecurityConfig.java`

### BUG-006 - JWT expiry was evaluated with the system clock, not the injected clock

- **Symptom:** Advancing the test `Clock` did not make tokens appear expired, because jjwt validated
  expiration against the real system clock.
- **Fix:** `JwtService.parse` now supplies jjwt with a clock adapter backed by the injected
  `java.time.Clock` (`.clock(() -> Date.from(Instant.now(clock)))`).
- **Files:** `backend/src/main/java/com/pulkit/tap2print/auth/JwtService.java`
- **Benefit:** Deterministic expiry tests and a single time source for issue and parse.

### BUG-007 - Refresh rotation compile error (wrong wrapped type)

- **Symptom:** `RotationResult` expected an `IssuedRefreshToken`, but the code passed the raw
  `RefreshToken` entity.
- **Fix:** Pass the `IssuedRefreshToken` record; use `rotated.user()` and `rotated.token().value()`
  at the call site.
- **Files:** `auth/RefreshTokenService.java`, `auth/AuthService.java`

### BUG-008 - Auth refresh call passed a token where a user was expected

- **Symptom:** After adding refresh support, `AuthService.refresh` built the response with the wrong
  object.
- **Fix:** Use `rotated.user()` for the `UserSummary` and `rotated.token().value()` for the new
  refresh token.
- **Files:** `auth/AuthService.java`

### BUG-009 - Test suite used `mongo:latest` instead of a pinned image

- **Symptom/Risk:** The scaffold's Testcontainers configuration used `mongo:latest`, which is not
  reproducible and did not explicitly request a replica set.
- **Fix:** `MongoTestBase` uses `mongo:7` and `.withReplicaSet()`.
- **Files:** `MongoTestBase.java`
- **Note:** `TestcontainersConfiguration` still uses `mongo:latest` but is no longer part of the
  active test setup.

---

## Part 2 - Architecture decision records (ADRs)

### ADR-001 - Package by feature

- **Decision:** Organize code as `auth`, `users`, `shops`, `devices`, `common`, not
  `controllers/services/repositories`.
- **Why:** Feature boundaries match the domain and the project rules; a change to shops stays in one
  package.
- **Consequence:** Shared infrastructure lives in `common`; cross-feature calls are explicit services
  (for example `DeviceService` -> `ShopAccessService`).

### ADR-002 - Opaque, hashed, rotating refresh tokens

- **Decision:** Refresh tokens are random 256-bit values stored only as SHA-256 hashes, grouped into
  families and rotated on every use; reuse revokes the family.
- **Why:** Enables server-side revocation (which self-contained JWT refresh tokens cannot do) and
  detects token theft without storing usable secrets.
- **Consequence:** Refresh is a DB lookup; a TTL index and explicit expiry check bound lifetime.

### ADR-003 - Refresh tokens in the body, no cookies

- **Decision:** `refreshToken` travels in JSON request/response bodies; CORS credentials are off.
- **Why:** Keeps the API client-agnostic (web/mobile/desktop) and avoids CSRF/cookie concerns.
- **Consequence:** Clients must persist the refresh token securely themselves; XSS in a browser
  client is the main risk, to be mitigated in the client layer.

### ADR-004 - Authorization in services, opaque 403s

- **Decision:** Every shop-scoped operation starts in `ShopAccessService`; missing resources and
  unauthorized access both return the same `403`.
- **Why:** Prevents IDOR and resource-existence probing; keeps controllers thin.
- **Consequence:** A genuinely missing shop is not a 404 for non-members by design.

### ADR-005 - Injected `Clock` everywhere, including JWT parsing

- **Decision:** Use `java.time.Clock` for all time; make jjwt use the same clock.
- **Why:** Testability and consistency; supports the "expired token 401 via clock in the future"
  requirement without sleeping.
- **Consequence:** Never call `Instant.now()` without the injected clock.

### ADR-006 - DTO records, never Mongo documents

- **Decision:** All responses use records such as `ShopResponse`, `DeviceResponse`,
  `ShopSettingsResponse`.
- **Why:** Prevents leaking persistence internals and keeps the API stable as documents evolve.
- **Consequence:** Explicit mapping functions live in services.

### ADR-007 - Money as `long` paise

- **Decision:** Prices are `long` minor units (`pricePerPageBwMinor`, `pricePerPageColorMinor`).
- **Why:** Avoids floating-point rounding; matches the project rule and INR currency.
- **Consequence:** Clients format paise to rupees for display.

### ADR-008 - TTL index plus application-level expiry

- **Decision:** `expiresAt` has a Mongo TTL index (`expireAfterSeconds=0`) and is also checked in
  `RefreshTokenService`.
- **Why:** TTL cleanup is asynchronous (Mongo's monitor runs periodically), so correctness cannot
  depend on it alone.
- **Consequence:** An expired-but-not-yet-deleted token is still rejected at refresh time.

### ADR-009 - One static shared Testcontainers MongoDB

- **Decision:** `MongoTestBase` starts one `mongo:7` replica-set container in a static initializer
  and shares it across test classes; each test clears documents (not indexes).
- **Why:** Fast, reproducible integration tests; a replica set is available for future transactions.
- **Consequence:** Tests must not depend on leftover data; the base class cleans before each test.

### ADR-010 - Explicit CORS allowlist

- **Decision:** Origins from configuration, fixed methods/headers, no credentials, no wildcard in
  `prod`.
- **Why:** Bearer-token APIs do not need credentialed CORS; an explicit allowlist is safer.
- **Consequence:** New headers or origins require a config/code change.

### ADR-011 - Two role dimensions

- **Decision:** Global `Role` (`SHOPKEEPER`/`CUSTOMER`) is separate from shop-level
  `ShopMemberRole` (`OWNER`/`STAFF`).
- **Why:** A user's platform role and their role inside a specific shop are different concepts; a
  shopkeeper can own one shop and staff another.
- **Consequence:** Services check both when needed (create shop checks global role; settings check
  shop role).

### ADR-012 - Soft deletes for membership and devices

- **Decision:** Removing a member sets `status=REMOVED`; revoking a device sets `revokedAt`.
- **Why:** Preserves history/auditability and supports reactivation; matches "receipts kept forever"
  philosophy for future records.
- **Consequence:** Queries must filter on active state; `addMember` reactivates a removed member.

### ADR-013 - `PageResponse` envelope

- **Decision:** Wrap Spring `Page` in a stable record `{content,page,size,totalElements,totalPages}`.
- **Why:** Avoids exposing Spring Data's serialization details and keeps the API contract explicit.
- **Consequence:** Clients read `content` rather than a bare array on list endpoints.

### ADR-014 - Default JWT secret fallback for local development

- **Decision:** Keep `${JWT_SECRET:<dev default>}` and fail only if the resolved secret is shorter
  than 32 bytes.
- **Why:** Keeps local development and tests frictionless while enforcing key strength.
- **Consequence:** Production **must** set `JWT_SECRET`; the default is public and must never be used
  in production. Recorded as an assumption, not a completed security control.

### ADR-015 - Self-service registration chooses a role

- **Decision:** `RegisterRequest` accepts `role`, so anyone can register as `SHOPKEEPER`.
- **Why:** Simplifies Part A and testing; no user-management/admin domain exists yet.
- **Consequence:** Not production-safe for open signup. A future invite/approval flow is required.
  Recorded as a known limitation.

---

## Part 3 - Assumptions recorded during Part A

These were deliberate choices made under the "do not ask questions; pick the safest option" rule.

| ID | Assumption |
| --- | --- |
| A-01 | Boot 4 connection config is `spring.mongodb.uri`; the older key is not used. |
| A-02 | The JWT secret has a dev fallback but is length-validated (>= 32 bytes). |
| A-03 | Register/login do not accept a device label, so `refresh_tokens.deviceLabel` is `null` for now. |
| A-04 | Refresh tokens are body-based; no cookies and no `allowCredentials`. |
| A-05 | Access tokens are not revocable; logout only revokes refresh families. |
| A-06 | Adding a non-existent member is `404`; adding a non-shopkeeper is `400`; duplicate active membership is `409`. |
| A-07 | Device list includes revoked devices (useful for an admin view); revocation is a soft delete. |
| A-08 | Lists are sorted by `createdAt` descending and paginated with `size` clamped to 100. |
| A-09 | Test cleanup deletes documents but keeps indexes so unique/TTL indexes remain in force. |
| A-10 | `subscriptionStatus` currently only models `TRIAL`; no billing state machine exists yet. |

---

## Part 4 - Printing core decisions and assumptions (Phase 6)

### ADR-016 - One conditional status write path

- **Decision:** Every job status change goes through `JobStateService.transition(jobId, expectedFrom,
  to, ...)`, which runs `findAndModify({_id, status: expectedFrom})`.
- **Why:** A state machine plus a single write path prevents ad-hoc status edits and makes
  concurrent transitions safe: exactly one caller matches the expected status.
- **Consequence:** All other services must reload/retry on `JOB_STATE_CONFLICT`; they never
  `save()` a job to change status.

### ADR-017 - Transactions plus bounded retries for races

- **Decision:** Claim, completion and failure run in `@Transactional` units backed by
  `MongoTransactionManager`; callers use `RetryExecutor` to retry write-race
  `DataAccessException`s and `RetryableOperationException`s.
- **Why:** Claim must not leave `PRINTING` without an attempt, and completion must not leave
  `COMPLETED` without a receipt. Retrying a whole short transaction after a MongoDB write conflict
  is safe because the work reloads state.
- **Consequence:** Retries are bounded (50) with short backoff; `DuplicateKeyException` is mapped to
  a `409` where it represents an expected race.

### ADR-018 - Per-shop receipt counters

- **Decision:** Receipt numbers come from `receipt_counters` via `findAndModify $inc` upsert on
  `_id = shopId`, formatted `R-%06d`.
- **Why:** Atomic allocation avoids duplicate numbers under concurrency without a central sequence.
- **Consequence:** Gaps are allowed when a transaction retries or rolls back; numbers are never
  reused. `{shopId, receiptNumber}` is still unique.

### ADR-019 - Pickup codes are one-time, HMAC-only secrets

- **Decision:** Generate a 6-digit `SecureRandom` code, return it once, store
  `HMAC-SHA256(app.pickup.secret, jobId + ":" + code)`, and compare with `MessageDigest.isEqual`.
- **Why:** A 6-digit code has low entropy; HMAC binds it to the job and a server secret so a database
  leak does not reveal usable codes. Constant-time comparison avoids timing leaks.
- **Consequence:** The raw code cannot be recovered; repeated idempotent job creation returns the
  original job without the code.

### ADR-020 - Walk-in jobs enter the queue directly

- **Decision:** Walk-in creation accepts document metadata only, sets `source=WALK_IN`,
  `cloudStatus=NONE`, `objectKey=null`, and creates the job in `QUEUED` with `expiresAt=now+24h`.
- **Why:** Upload/S3 lifecycle is a separate milestone; the print queue core must not depend on it.
- **Consequence:** Customer-QR upload and deletion flows remain follow-up work.

### ADR-021 - Multi-instance schedulers use conditional writes

- **Decision:** Lease reconciliation and scheduled-job promotion loop over candidates and mutate
  through conditional `findAndModify`/`transition`.
- **Why:** Multiple backend instances may run schedulers; a conditional write guarantees only one
  instance handles a given job.
- **Consequence:** A loser simply observes no match and re-queries; no distributed lock is required.

### ADR-022 - Office/text public uploads are converted to PDF server-side with LibreOffice

- **Decision:** Accept PDF, JPEG, PNG, WEBP, TXT, DOCX, legacy DOC, ODT, RTF, PPTX, and XLSX.
  Images are still embedded as one-page PDFs by `DocumentConversionService`; office/text files are
  uploaded raw and converted by `LibreOfficeConverter` during `complete(...)`. Each run uses an
  isolated temp directory and a unique `-env:UserInstallation=file:///tmp/lo-<uuid>`, flags
  `--headless --norestore --nologo --nodefault --nofirststartwizard`, a strict 30s timeout with
  process kill, an output-size cap, and cleanup in `finally`. Converted PDFs overwrite the original
  object key.
- **Why:** Server-side LibreOffice conversion gives faithful formatting, tables, images, and
  non-Latin scripts (Noto fonts), keeps the shopkeeper pipeline PDF-authoritative, and keeps the
  stored artifact verifiable (`pageCount`, `checksumSha256`, `sizeBytes`).
- **Consequence:** TXT and DOCX have a text-only fallback when LibreOffice is unavailable; DOC,
  ODT, RTF, PPTX, and XLSX return a safe `400` without LibreOffice. Corrupt, password-protected, or
  timed-out files return a safe `400`. Clients normalize WEBP to JPEG before upload.

### ADR-023 - Payments are method/status fields on the job with server-authoritative amounts

- **Decision:** Store `paymentMethod`, `paymentStatus`, `amountDueMinor`, `paymentReference`, and
  `paidAt` on `printing_jobs`; snapshot them on receipts and overlay live job payment state when
  serializing receipts. Public tracking endpoints let customers choose `CASH`/`UPI`, request a
  server-built `upi://pay` link, and mark `PENDING_VERIFICATION` with an optional reference. Shop
  members mark `PAID` or reset to `UNPAID`. UPI amounts are always computed from pricing, never
  accepted from the client.
- **Why:** Payment state must be consistent across customer tracking, shop queue/printed/receipt
  views, and realtime updates without trusting client-supplied amounts or storing secrets.
- **Consequence:** Shop settings validate `upiId` as a VPA and add `upiPayeeName`, `acceptsCash`,
  and `acceptsUpi`. Public QR/tracking expose only safe payment capability fields. Payment changes
  emit `PAYMENT_UPDATED` shop events and audit events whose metadata excludes UTR references.

### ADR-024 - Combined multi-file uploads are converted and merged server-side

- **Decision:** `POST /public/qr/{token}/uploads` accepts an ordered `parts[]` list (up to 20),
  returns one presigned URL per part, and `complete` validates/converts each part, merges all PDFs
  in order with PDFBox, stores one combined PDF at the job's `objectKey`, deletes the raw parts,
  and unsets `uploadParts`. One page count, price, and pickup code result.
- **Why:** Office/text files can only be converted on the server, so client-side merging would
  fragment a multi-file job or require re-implementing conversion on every client.
- **Consequence:** Partial failures fail the whole job atomically, raw part objects are cleaned up,
  and clients keep reorder/remove/per-file upload status UX while waiting for server-confirmed page
  counts and pricing.

### Part 4 assumptions

| ID | Assumption |
| --- | --- |
| P-01 | Pickup HMAC message is `jobId + ":" + code` with `app.pickup.secret` as the HMAC key. |
| P-02 | Lease extension sends `deviceId` in the body because devices have no credentials yet. |
| P-03 | Walk-in requests use nested `options`/`document` metadata; no object key is accepted. |
| P-04 | Reprints never change job status; only attempts and receipts are added. |
| P-05 | Receipt amount uses unique selected pages when `pageRange` is present, otherwise `pageCount`. |
| P-06 | Duplex discount is applied to the final `pages * copies * rate` amount using integer paise math. |
| P-07 | Scheduling runs every 30s in production and is disabled in tests, which call scheduler methods directly. |
