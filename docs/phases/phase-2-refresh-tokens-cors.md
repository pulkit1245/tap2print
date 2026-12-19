# Phase 2 - Refresh Tokens and CORS (Task 1)

> Status: Implemented / Verified.
> Date: 2026-12-15.
> Verified by: `cd backend && ./mvnw test` (green).

## Goal

Add secure long-lived sessions via rotating refresh tokens, and make the API usable from configured
browser origins without weakening the stateless security model.

## Scope delivered

### Refresh token collection

`refresh_tokens` document with:

| Field | Purpose |
| --- | --- |
| `id` | Mongo id |
| `userId` | Token owner |
| `tokenHash` | SHA-256 hex of a 256-bit random token; unique |
| `familyId` | Rotation family UUID |
| `deviceLabel` | Reserved; currently null |
| `createdAt` | Issue time |
| `expiresAt` | Issue time + 30 days; TTL index |
| `revokedAt` | Null while active |
| `replacedBy` | Id of the replacement token |

Indexes: unique `tokenHash`, `familyId`, `userId`, TTL on `expiresAt` (`expireAfter = "0s"`).

### Token lifecycle

- Register and login return an access token and a refresh token.
- Access token: 15 minutes. Refresh token: 30 days.
- Refresh tokens are sent in the request body, never cookies.
- `POST /api/v1/auth/refresh`: rotates within the family; the old token is marked revoked and linked
  via `replacedBy`; the response contains a new access token and a new refresh token.
- Reuse of a revoked token revokes the entire family and returns `401`.
- `POST /api/v1/auth/logout`: revokes the whole family; idempotent `204`.
- Both endpoints are public.
- Expired tokens are rejected by the service; the TTL index eventually deletes documents.

### API contract changes

- `AuthResponse` gains `refreshToken`.
- New `RefreshRequest { refreshToken }`.
- New endpoints:
  - `POST /api/v1/auth/refresh`
  - `POST /api/v1/auth/logout`

### CORS

- `SecurityConfig` defines a `CorsConfigurationSource`.
- Origins from `app.cors.allowed-origins` / `CORS_ALLOWED_ORIGINS`, comma separated.
- Methods: `GET, POST, PATCH, PUT, DELETE, OPTIONS`.
- Headers: `Authorization, Content-Type, Idempotency-Key`.
- No credentials.
- Max age 3600s.
- Empty origin list fails startup; `*` fails startup under the `prod` profile.

## Files

- `auth/RefreshToken.java`
- `auth/RefreshTokenRepository.java`
- `auth/RefreshTokenService.java`
- `auth/dto/RefreshRequest.java`
- `auth/dto/AuthResponse.java`
- `auth/AuthService.java`
- `auth/AuthController.java`
- `common/SecurityConfig.java`
- `resources/application.yml`
- `test/.../auth/RefreshTokenIntegrationTest.java`

## Implementation detail

- Raw token: 32 bytes from `SecureRandom`, Base64 URL encoded without padding.
- Storage: SHA-256 hex only; raw tokens are never persisted or logged.
- `rotate` flow:
  1. Hash and look up.
  2. Unknown -> 401.
  3. Revoked -> revoke family -> 401.
  4. Expired -> 401.
  5. User missing/disabled -> 401.
  6. Create replacement in the same family, revoke the old token, return the new pair.
- `revoke` (logout) looks up by hash and revokes active family members; unknown token -> no-op.
- `RefreshTokenService` reads lifetime from `app.jwt.refresh-token-days` (default 30).

## Decisions and assumptions

- Opaque hashed refresh tokens instead of JWT refresh tokens (ADR-002).
- Body-based tokens and no CORS credentials (ADR-003).
- TTL plus explicit expiry check (ADR-008).
- Rotation is not transactional in this phase; recorded as a limitation and future improvement.

## Tests and verification

`RefreshTokenIntegrationTest` (5):

- rotation returns fresh tokens
- old token rejected after rotation
- reusing a revoked token revokes the whole family
- expired refresh token rejected (clock +31 days)
- logout revokes the family

Result: green.

## Follow-ups

- Wrap rotation in a Mongo transaction before high-concurrency use.
- Add login rate limiting.
- Decide whether to accept a `deviceLabel` at login/refresh.
- Access tokens still cannot be revoked before expiry.
