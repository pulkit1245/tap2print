# Backend Architecture

> Status: Implemented / Verified. Last verified 2026-12-19.

## 1. Shape of the application

The backend is a single Spring Boot 4.1.1 application (`com.pulkit.tap2print.Tap2printApplication`)
using Spring MVC, Spring Security, Spring Data MongoDB, bean validation, and Actuator. It is a
stateless JSON REST API; there are no server-side sessions and no cookies.

```
HTTP request
   |
   v
[CORS filter] -> [Spring Security filter chain]
                     |
                     +-- JwtAuthFilter (OncePerRequestFilter)
                     |     parses `Authorization: Bearer <jwt>`
                     |     sets UsernamePasswordAuthenticationToken(AuthPrincipal)
                     |
                     +-- Authorization rules
                     |     permitAll: /api/v1/auth/**, /actuator/health
                     |     authenticated: everything else
                     |     401/403 written as ApiError JSON
                     v
                 Controller (thin, @AuthenticationPrincipal AuthPrincipal)
                     |
                     v
                 Service (business rules + authorization)
                     |
                     +-- ShopAccessService.requireMember / requireOwner
                     +-- DeviceAccessService.requireUsable
                     |
                     v
                 Repository (Spring Data Mongo)
                     |
                     v
                 MongoDB 7 (replica set rs0)
```

Global REST error handling is centralized in `GlobalExceptionHandler` (`@RestControllerAdvice`),
which converts domain exceptions and validation failures into the shared `ApiError` record.

## 2. Package structure and responsibilities

| Package | Key classes | Responsibility |
| --- | --- | --- |
| `common` | `ApiError`, `GlobalExceptionHandler`, `ClockConfig`, `SecurityConfig`, `PageResponse`, exceptions, `MongoTransactionConfig`, `RetryExecutor`, `OpenApiConfig` | Cross-cutting concerns |
| `users` | `User`, `Role`, `UserStatus`, `UserRepository`, `UserController` | User persistence and `/users/me` |
| `auth` | `AuthController`, `AuthService`, `JwtService`, `JwtAuthFilter`, `AuthPrincipal`, `RefreshToken`, `RefreshTokenRepository`, `RefreshTokenService`, DTOs | Registration, login, access/refresh token lifecycle |
| `shops` | `Shop`, `ShopSettings`, `ShopMember`, enums, `ShopRepository`, `ShopAccessService`, `ShopService`, `ShopController`, DTOs | Shop aggregate, membership, settings, shop-level authz |
| `devices` | `Device`, `Platform`, `DeviceRepository`, `DeviceAccessService`, `DeviceService`, `DeviceController`, DTOs | Shop devices, heartbeat, revocation, device authz |
| `printing` | `PrintingJob`, `JobStatus`, `JobStateService`, `JobService`, `ClaimService`, pickup/scheduler services, `PrintingJobController`, DTOs | Walk-in jobs, status machine, claim/lease, pickup verification, schedulers |
| `attempts` | `PrintAttempt`, enums, `AttemptTxService`, `PrintAttemptService`, `PrintAttemptController`, DTOs | Original/reprint attempts, complete/fail/extend-lease |
| `receipts` | `Receipt`, `ReceiptNumberService`, `PricingService`, `ReceiptService`, `ReceiptController`, DTOs | Permanent receipts, per-shop numbering, pricing, UPI URI |
| `payments` | `PaymentService`, `PaymentMethod`, `PaymentStatus`, `UpiPaymentUri`, DTOs | Customer cash/UPI selection, server-built UPI deep links, shop mark-paid/reset |
| `publicapi` | `PublicController`, `PublicUploadService`, `DocumentConversionService`, `LibreOfficeConverter`, `PublicTrackingService`, `PublicQrService` | Anonymous QR upload/tracking/payment, server-side conversion and multi-file merge |
| `storage` | `StorageService`, `S3StorageService` | Private S3/MinIO objects and presigned URLs |
| `qrsessions`, `events`, `audit`, `retention`, `ratelimit` | QR sessions, shop events/SSE, audit trail, 24h cleanup, public rate limits | Operational infrastructure |

Conventions:

- Controllers are thin: validate input, delegate to a service, map HTTP status.
- Services own business rules and authorization checks.
- Repositories are Spring Data Mongo interfaces.
- API responses use Java `record` DTOs. Mongo documents are never returned directly.
- Lombok `@RequiredArgsConstructor` is used for constructor injection.

## 3. Cross-cutting infrastructure

### 3.1 Time

- `ClockConfig` exposes a single `Clock` bean (`Clock.systemUTC()`).
- All services and `JwtService` take `Clock` by constructor injection.
- Timestamps are `Instant` in UTC.
- Tests replace `Clock` with `MutableClock` via `TestClockConfig` so token expiry can be tested.
- `JwtService.parse` also adapts the injected `java.time.Clock` into jjwt's clock so token
  expiration is evaluated against the same time source used to issue it.

### 3.2 Errors

All errors are rendered as:

```json
{
  "timestamp": "2026-12-15T16:00:00Z",
  "status": 403,
  "code": "FORBIDDEN",
  "message": "Access denied",
  "path": "/api/v1/shops/664..."
}
```

Handled exception -> status mapping is in [03-api-reference.md](03-api-reference.md#errors).

### 3.3 Pagination

List endpoints return `PageResponse<T>`:

```json
{
  "content": [ ... ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

`page` defaults to 0. `size` defaults to 20 and is clamped to `1..100`. Lists are sorted by
`createdAt` descending where applicable. This satisfies the "lists paginated, max 100" rule.

### 3.4 JSON

Boot 4 uses Jackson 3. Import `tools.jackson.databind.ObjectMapper` (used in `SecurityConfig` and
tests), not the Jackson 2 package.

## 4. Configuration

`backend/src/main/resources/application.yml`:

| Property | Default / source | Purpose |
| --- | --- | --- |
| `spring.mongodb.uri` | `${MONGODB_URI:mongodb://localhost:27017/tap2print?replicaSet=rs0&directConnection=true}` | MongoDB connection (Boot 4 driver-level property) |
| `spring.data.mongodb.auto-index-creation` | `true` | Creates annotated indexes at startup |
| `server.port` | `8080` | HTTP port |
| `management.endpoints.web.exposure.include` | `health,info` | Actuator exposure |
| `app.jwt.secret` | `${JWT_SECRET:dev-only-...}` | HS256 signing key; must be >= 32 bytes |
| `app.jwt.access-token-minutes` | `15` | Access token lifetime |
| `app.jwt.refresh-token-days` | `30` | Refresh token lifetime |
| `app.cors.allowed-origins` | `${CORS_ALLOWED_ORIGINS:http://localhost:5173}` | Comma-separated allowed origins |
| `app.conversion.libreoffice-path` | `${LIBREOFFICE_PATH:soffice}` | LibreOffice executable used for office/text conversion |
| `app.conversion.timeout-seconds` | `30` | Hard timeout per conversion (process killed on expiry) |
| `app.conversion.max-output-bytes` | `104857600` | Reject converted output larger than 100 MB |
| `app.pickup` / `app.tracking` | dev-only defaults | Secrets for pickup and tracking tokens |
| `app.storage.*` | `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_PATH_STYLE` | Private S3/MinIO bucket and endpoint |

**Important Boot 4 migration detail:** Mongo connection settings moved from
`spring.data.mongodb.*` to `spring.mongodb.*` in this Boot version. `spring.data.mongodb.*` still
holds Spring Data options (for example `auto-index-creation`). Using the old URI key silently falls
back to `localhost:27017`. See [06-bugs-and-decisions.md](06-bugs-and-decisions.md#bug-3).

### 4.1 Environment variables

| Variable | Required in prod | Notes |
| --- | --- | --- |
| `JWT_SECRET` | Yes | At least 32 bytes; app fails fast otherwise |
| `MONGODB_URI` | Yes | Point at the replica set |
| `CORS_ALLOWED_ORIGINS` | Yes | Comma-separated; `*` rejected under `prod` profile |

Profiles: a `prod` profile is referenced only for the CORS wildcard guard. No other profile-specific
configuration exists yet.

## 5. Request lifecycle details

### 5.1 Registration / login

1. Controller validates the request record.
2. `AuthService` normalizes email (`trim().toLowerCase()`).
3. Register: check existence, BCrypt-hash password, save user (`DuplicateKeyException` -> 409),
   issue access JWT and a new refresh-token family.
4. Login: load by email, verify BCrypt password and `ACTIVE` status, issue access JWT and refresh
   token. Wrong password, unknown email, or disabled user all return the same 401 message.
5. Response is `AuthResponse` with `accessToken`, `refreshToken`, `tokenType`, `expiresInSeconds`,
   and a `UserSummary`.

### 5.2 Refresh

1. Client posts `{ "refreshToken": "..." }` to `/api/v1/auth/refresh`.
2. `RefreshTokenService.rotate` hashes the presented token (SHA-256 hex) and looks it up.
3. Unknown -> 401.
4. Already revoked -> revoke the entire family (reuse/theft detection) -> 401.
5. Expired by `expiresAt` -> 401.
6. User missing or not `ACTIVE` -> 401.
7. Otherwise create a new token in the same family, mark the old token revoked with
   `replacedBy = newToken.id`, and return a new access token + the new refresh token.

### 5.3 Logout

`RefreshTokenService.revoke` finds the token by hash (if any) and revokes every not-yet-revoked token
in its family. It is idempotent: an unknown token still returns 204. Access tokens are not revoked.

### 5.4 Shop-scoped request

Any shop-scoped service method first calls `ShopAccessService.requireMember(shopId, userId)` or
`requireOwner(...)`. Both load the shop and throw the same `ForbiddenException("Access denied")` if
the shop does not exist or the user is not an `ACTIVE` member with the required role. This prevents
existence probing.

### 5.5 Device-scoped request

`DeviceAccessService.requireUsable(deviceId, userId, shopId)` throws the same 403 when the device is
missing, revoked, owned by another user, or belongs to another shop. Services additionally require
shop membership where appropriate.

## 6. Persistence approach

- Documents are annotated with `@Document(collection = "...")` and `@Id`.
- Optimistic locking via `@Version` on `Shop`.
- Embedded value objects: `ShopSettings`, `ShopMember`.
- Indexes are declared on entity fields with `@Indexed` (including TTL and unique indexes) and are
  created because `auto-index-creation` is enabled.
- No transactions are used (single-node replica set is available for future use).
- No references are DB-enforced; IDs are validated by services.

See [02-database.md](02-database.md) for exact schemas and indexes.

### 6.1 Print-ready document normalization

Public QR uploads are normalized to PDF before they enter the shopkeeper queue. PDFs are validated
as-is; JPEG/PNG are embedded into a PDF; office/text files (`.docx`, `.doc`, `.odt`, `.rtf`,
`.pptx`, `.xlsx`, `.txt`) are converted by `publicapi/LibreOfficeConverter` (isolated temp dir and
`-env:UserInstallation`, flags `--headless --norestore --nologo --nodefault --nofirststartwizard`,
strict timeout with kill, cleanup in `finally`) and images are normalized by
`DocumentConversionService` during upload completion. Converted bytes overwrite the raw object at
the same `objectKey`, so `PrintingJob.document` always describes a verifiable PDF. Combined
multi-file uploads send ordered `parts[]`; `complete` converts each part and merges them into one
PDF at the job's `objectKey`, then deletes the part objects. If LibreOffice is absent, TXT/DOCX
fall back to text-only PDFs and DOC/ODT/RTF/PPTX/XLSX return a safe `400`.

### 6.2 Payments

`payments/PaymentService` stores payment state on `printing_jobs` (`paymentMethod`,
`paymentStatus`, `amountDueMinor`, `paymentReference`, `paidAt`) using atomic conditional updates.
Receipts overlay live job payment state when serialized. Public tracking endpoints select cash/UPI,
return a server-built `upi://pay` link with authoritative `am`, and mark UPI jobs
`PENDING_VERIFICATION` with an optional reference. Shop members mark jobs `PAID` or reset them to
`UNPAID`; every change emits `PAYMENT_UPDATED` and an audit event whose metadata excludes UTRs.

## 7. What is deliberately absent

- Push notifications (a `pushToken` field is stored, but nothing sends notifications).
- Automated UPI payment verification/webhooks; the shopkeeper confirms payment manually.
- Subscription state machine beyond `TRIAL`.
- Multi-instance concerns beyond the MongoDB-backed locks/leases and rate-limit store.
- Observability beyond Actuator health/info.
- Desktop client (planned) and production deployment manifests beyond `infra/docker-compose.yml`.
