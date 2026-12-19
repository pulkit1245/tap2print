# Security Design

> Status: Implemented / Verified. Last verified 2026-12-15.
> Sources: `common/SecurityConfig.java`, `auth/JwtService.java`, `auth/JwtAuthFilter.java`,
> `auth/AuthService.java`, `auth/RefreshTokenService.java`, `shops/ShopAccessService.java`,
> `devices/DeviceAccessService.java`.

## 1. Authentication

### 1.1 Password storage

- Passwords are hashed with Spring Security `BCryptPasswordEncoder`.
- The hash is stored in `users.passwordHash` and never returned by any endpoint.
- Registration requires 8..72 characters (BCrypt's effective input limit is 72 bytes).
- Login compares with `PasswordEncoder.matches`.
- Unknown email, wrong password, and `DISABLED` status produce the identical `401` response, so
  attackers cannot enumerate accounts through login.

### 1.2 Access tokens (JWT)

- Algorithm: HS256 via jjwt 0.12.6.
- Claims:
  - `sub` = user id
  - `role` = `SHOPKEEPER` or `CUSTOMER`
  - `iat`, `exp`
- Lifetime: 15 minutes (`app.jwt.access-token-minutes`).
- Signing key: `app.jwt.secret`, sourced from env `JWT_SECRET`.
- Startup fails with `IllegalStateException` if the secret is shorter than 32 bytes.
- `JwtService.parse` validates signature and expiry using the injected `java.time.Clock` (adapted to
  jjwt), so tests can time-travel.
- Access tokens are **not** revocable server-side today. Logout/disable takes effect for new logins,
  but an already-issued access token remains valid until it expires (<= 15 minutes).

### 1.3 Refresh tokens

- Opaque random value: 32 bytes (256 bits) from `SecureRandom`, Base64 URL encoded without padding.
- Only a SHA-256 hex hash is stored (`refresh_tokens.tokenHash`, unique index).
- Lifetime: 30 days (`app.jwt.refresh-token-days`); also enforced by a Mongo TTL index on
  `expiresAt`.
- Delivered in the response body and sent back in the request body; **no cookies**.
- Rotation: every refresh creates a new token in the same `familyId`; the previous token gets
  `revokedAt` and `replacedBy`.
- Reuse detection: presenting a revoked token revokes the whole family and returns `401`. This is the
  standard refresh-token-rotation theft mitigation.
- Logout revokes the family. Idempotent and returns `204` even for unknown tokens.
- On refresh/login/register, the user must be `ACTIVE`; disabled users cannot obtain new tokens.
- `deviceLabel` exists in the schema but is currently always `null`; register/login do not accept a
  device label yet.

## 2. Authorization

### 2.1 Route-level

`SecurityConfig`:

- CSRF disabled (stateless JSON API, no cookies).
- Session management `STATELESS`.
- Public: `/api/v1/auth/**`, `/actuator/health`, and the OpenAPI paths
  (`/v3/api-docs/**`, `/swagger-ui/**`, `/swagger-ui.html`). Springdoc is enabled only under the
  `dev` profile.
- Everything else: authenticated.
- `JwtAuthFilter` runs before `UsernamePasswordAuthenticationFilter`.
- 401/403 are written directly as `ApiError` JSON with `code` `UNAUTHORIZED` / `FORBIDDEN`.
- Method security is enabled (`@EnableMethodSecurity`) but no `@PreAuthorize` is used yet; authz is
  enforced in services.

### 2.2 Principal

`JwtAuthFilter` reads `Authorization: Bearer <token>`, validates it, builds
`AuthPrincipal(userId, role)`, and grants `ROLE_<ROLE>`. Controllers receive it via
`@AuthenticationPrincipal AuthPrincipal`. Invalid tokens are ignored by the filter; protected routes
then fail authentication with 401.

### 2.3 Service-level (authoritative)

All shop-scoped operations begin with `ShopAccessService`:

- `requireMember(shopId, userId)`: shop must exist and the user must have an `ACTIVE` membership.
- `requireOwner(shopId, userId)`: same, but the membership role must be `OWNER`.

Both throw the same `ForbiddenException("Access denied")` for a missing shop and a non-member, so
callers cannot distinguish "shop does not exist" from "you lack access".

Device access uses `DeviceAccessService.requireUsable(deviceId, userId, shopId)`:

- device must exist,
- `revokedAt` must be null,
- `userId` must match the caller,
- `shopId` must match the expected shop.

All four failures produce the same `403`. `DeviceService.heartbeat` additionally verifies the caller
is still an active shop member.

Printing authorization:

- Job endpoints load the job first, then call `requireMember(job.shopId, userId)`; cancel/requeue
  also require membership.
- Claim, completion, failure, lease extension and reprints additionally call
  `DeviceAccessService.requireUsable(deviceId, userId, shopId)`. Completion/failure require the
  device recorded on the attempt, so another shop member cannot finish someone else's print.
- Receipt list/read endpoints load the job/receipt and require membership of its shop.
- Walk-in creation and job lists start with `requireMember(shopId, userId)`.
- The pickup code is checked only by members; five wrong codes lock pickup for 15 minutes.

Global role checks:

- Only global `SHOPKEEPER` users can create a shop; `CUSTOMER` gets `403`.
- Adding a member requires the target to exist, be a `SHOPKEEPER`, and be `ACTIVE`.

### 2.4 Role matrix

| Action | CUSTOMER | SHOPKEEPER | Shop OWNER | Shop STAFF |
| --- | --- | --- | --- | --- |
| Register/login/refresh/logout | yes | yes | yes | yes |
| `GET /users/me` | yes | yes | yes | yes |
| Create shop | no | yes | yes (as creator) | yes (if shopkeeper) |
| List own shops | yes (empty) | yes | yes | yes |
| Read a shop | no | only if member | yes | yes |
| Change settings | no | no | yes | no |
| Add/remove members | no | no | yes | no |
| Register device | no | only if member | yes | yes |
| List devices | no | only if member | yes | yes |
| Heartbeat own device | no | only if member+owner | yes | yes |
| Revoke device | no | no | yes | no |
| Create/list/read/cancel/requeue jobs | no | only if member | yes | yes |
| Claim/reprint/verify pickup | no | only if member (+ usable device) | yes | yes |
| Complete/fail/extend lease | no | owning device + member | yes | yes |
| Read job/shop receipts | no | only if member | yes | yes |

## 3. CORS

Configured in `SecurityConfig.corsConfigurationSource`:

- Origins: comma-separated `app.cors.allowed-origins` (env `CORS_ALLOWED_ORIGINS`). Empty list
  fails startup.
- Methods: `GET, POST, PATCH, PUT, DELETE, OPTIONS`.
- Headers: `Authorization, Content-Type, Idempotency-Key, X-Upload-Token, Last-Event-ID`.
- `allowCredentials=false` (refresh tokens are body-based, not cookies).
- Max age 3600s.
- Wildcard `*` is rejected at startup when the `prod` profile is active.

## 4. Filter registration safety

`JwtAuthFilter` is a `@Component`, so Spring Boot would auto-register it as a servlet filter **and**
`SecurityConfig` adds it to the security chain. To prevent double execution, a
`FilterRegistrationBean<JwtAuthFilter>` with `setEnabled(false)` is registered. This is an important
correctness detail; do not remove it.

## 5. Input validation and error hygiene

- Jakarta validation on request DTOs (`@NotBlank`, `@Email`, `@Size`, `@Min`, `@Max`).
- `GlobalExceptionHandler` maps validation/malformed-body/type-mismatch to `400`.
- The catch-all handler logs the real exception server-side and returns only
  `{"code":"INTERNAL_ERROR","message":"Something went wrong"}`.
- Shop settings ranges are validated before persistence.
- Timezone strings are validated with `ZoneId.of`.

### 5.1 Public upload content validation (Phase 9/10)

Source: `publicapi/DocumentConversionService.java`, `publicapi/LibreOfficeConverter.java`,
`publicapi/PublicUploadService.java`.

- Explicit MIME allowlist: PDF, JPEG, PNG, WEBP, TXT, DOCX, DOC, ODT, RTF, PPTX, XLSX. Extensions
  are not trusted; magic bytes/signatures (and ZIP structure for OOXML/ODT) are checked.
- Legacy `.doc` is now accepted and converted server-side; unsupported types are rejected before a
  QR upload slot is consumed.
- Declared size is checked against `ShopSettings.maxFileSizeMb` at initiate; at completion the
  stored object size is checked and the stream is read with a hard byte cap before conversion.
- Page limits are enforced after conversion against `ShopSettings.maxPagesPerJob`, and the
  existing page-range pricing validation still runs.
- Office/text conversion runs LibreOffice headless per file in an isolated temp directory with a
  unique `-env:UserInstallation=file:///tmp/lo-<uuid>`, flags `--headless --norestore --nologo
  --nodefault --nofirststartwizard`, a strict ~30s timeout with hard process kill, an output-size
  cap, and guaranteed cleanup in `finally`. Conversion never executes macros and treats input as
  untrusted. DOCX/TXT fall back to server-side text-only PDF rendering if LibreOffice is
  unavailable; DOC/ODT/RTF/PPTX/XLSX return a safe `400` in that case.
- On any validation/conversion failure the raw object(s) are deleted, the job is marked
  `UPLOAD_FAILED`, and only a safe message is returned. Filenames, tokens, presigned URLs, file
  contents, and converted output are never logged.
- Server-side image conversion decodes with ImageIO, bounds dimensions, and embeds the image into a
  PDF; it never writes a temporary plaintext file.
- Payment public endpoints are anonymous and scoped by the unguessable tracking token. UPI deep
  links are built server-side from pricing and shop settings; client-supplied amounts or payee
  data are never accepted. Audit metadata never stores UTR/reference values.

## 6. Sensitive data handling

- Passwords: only BCrypt hashes stored; never logged or returned.
- Refresh tokens: only SHA-256 hashes stored; raw values never logged.
- Access tokens: never logged.
- `ApiError` never includes stack traces or internal identifiers beyond the request path.
- Pickup codes are returned exactly once from walk-in creation and stored only as
  `HMAC-SHA256(app.pickup.secret, jobId + ":" + code)`. Verification uses
  `MessageDigest.isEqual` (constant time). Pickup codes are never logged.
- Job DTOs never expose `document.objectKey`, `checksumSha256`, pickup/tracking hashes, or claim
  device/attempt details.
- `pushToken` is stored and currently returned in `DeviceResponse`. It is not a secret on the level
  of a password, but be aware it is exposed to active shop members via the device list.

## 7. Known security limitations (intentional for Part A)

1. No access-token revocation/denylist. A stolen access token works until expiry (max 15 min).
2. Open self-registration lets anyone claim `SHOPKEEPER`; no email verification or admin approval.
3. No rate limiting / brute-force protection on login or refresh.
4. No password reset or account email verification flows.
5. No audit log for sensitive actions.
6. Refresh-token rotation is not transactional. A crash between creating the replacement and
   revoking the old token could leave two valid tokens; the reuse-detection path limits but does not
   eliminate the window. A Mongo transaction (the replica set supports it) is the future fix.
7. CORS only restricts browsers; it is not an API authentication mechanism.
8. No secrets management beyond environment variables; the default JWT secret is dev-only and must
   be overridden in production.
9. Device `pushToken` is returned to members; future notification work should review exposure.
10. No per-tenant data isolation at the database level; authorization is service-enforced.
11. Devices do not have their own credentials yet; lease extension sends `deviceId` in the body and
    relies on the authenticated user owning that device. A device token is future work.
12. The TXT/DOCX fallback when LibreOffice is unavailable is text-only (no tables/images) and uses
    built-in fonts; install LibreOffice plus Noto fonts (`fonts-noto-core`, `fonts-noto-devanagari`)
    for full formatting and Devanagari/Hindi rendering.
13. UPI payment verification is manual: a customer marking "I have paid" moves the job to
    `PENDING_VERIFICATION`, and a shop member must confirm `PAID`. No bank/UPI webhook is called.

## 8. Production checklist (before deploying)

- [ ] Set a strong random `JWT_SECRET` (>= 32 bytes).
- [ ] Set `MONGODB_URI` to the production replica set with auth enabled.
- [ ] Set `CORS_ALLOWED_ORIGINS` to explicit frontends; never `*`.
- [ ] Run behind TLS (Nginx) so bearer tokens are not sent in clear text.
- [ ] Restrict Actuator exposure; only `health` is currently public.
- [ ] Ensure logs do not capture request bodies containing credentials or tokens.
- [ ] Add rate limiting at the edge for `/api/v1/auth/**`.
