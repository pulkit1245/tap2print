# Phase 1 - Foundation Audit and Auth Hardening (Task 0)

> Status: Implemented / Verified.
> Date: 2026-12-15.
> Verified by: `cd backend && ./mvnw test` (green).

## Goal

Audit the scaffold, fix correctness/security defects, make the test infrastructure production-grade,
and pin the authentication behavior with integration tests.

## Scope delivered

### User model

- Fields are now exactly: `id`, `email` (unique index, lowercased), `passwordHash`, `displayName`,
  `role`, `status`, `createdAt`.
- Removed the redundant `userStatus` field; `status` is the single source of truth.
- Email is normalized with `trim().toLowerCase()` on register and login.

### Auth service

- Uses `org.springframework.dao.DuplicateKeyException` to handle the unique-email race and map it to
  `409`.
- Constructor injection via Lombok `@RequiredArgsConstructor`.
- Disabled users cannot log in (`401`, same message as bad credentials).

### Security configuration

- Stateless sessions, CSRF disabled.
- Public routes only `/api/v1/auth/**` and `/actuator/health`.
- `401` and `403` rendered as `ApiError` JSON.
- Duplicate `JwtAuthFilter` registration disabled with
  `FilterRegistrationBean.setEnabled(false)`.

### JWT

- Secret comes from `app.jwt.secret`, sourced from env `JWT_SECRET` (with a dev fallback).
- Startup fails if the secret is shorter than 32 bytes.
- Access token lifetime set to 15 minutes.
- `JwtService.parse` validates expiry with the injected `Clock`.

### Test infrastructure

- `MongoTestBase`: static `mongo:7` container started `.withReplicaSet()`, `@DynamicPropertySource`
  for `spring.mongodb.uri`, per-test document cleanup, and helpers.
- `MutableClock` + `TestClockConfig` (`@Primary Clock`).
- `Tap2printApplicationTests` now extends `MongoTestBase`.
- `AuthIntegrationTest` with 8 tests.

### Robustness

- `GlobalExceptionHandler` now returns `400` for malformed JSON, method-level validation failures,
  and argument type mismatches.

### Tooling

- Restored `.mvn/wrapper/maven-wrapper.properties` so `./mvnw` works.

## Files

- `users/User.java`
- `auth/JwtService.java`
- `auth/AuthService.java`
- `common/SecurityConfig.java`
- `common/GlobalExceptionHandler.java`
- `resources/application.yml`
- `test/.../MongoTestBase.java`
- `test/.../support/MutableClock.java`
- `test/.../support/TestClockConfig.java`
- `test/.../auth/AuthIntegrationTest.java`
- `test/.../Tap2printApplicationTests.java`
- `.mvn/wrapper/maven-wrapper.properties`

## Data model / indexes

- `users.email` unique index (already annotated; now the only status field).

## API

- Existing: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/users/me`.
- Behavior change: access token lifetime is 15 minutes instead of 30.
- Behavior change: `AuthResponse` later gains `refreshToken` in Phase 2.

## Decisions and assumptions

- Keep a dev default JWT secret but enforce length; production must override (ADR-014).
- Test with a controllable clock; adapt jjwt's clock to it (ADR-005).
- Testcontainers pinned to `mongo:7` with a replica set (ADR-009).

## Bugs fixed in this phase

- BUG-001 Maven wrapper, BUG-003 Boot 4 Mongo key, BUG-004 duplicate user status, BUG-005 filter
  double registration, BUG-006 JWT clock, BUG-009 test image. See
  [../06-bugs-and-decisions.md](../06-bugs-and-decisions.md).

## Tests and verification

`AuthIntegrationTest`:

- register 201 with tokens and lowercased email
- duplicate email 409
- short password 400
- wrong password 401
- missing token 401
- tampered token 401
- expired token 401 (clock advanced 16 minutes)
- disabled user cannot log in

Result: 25 total tests green after the later phases; Phase 1's 8 auth tests pass.

## Follow-ups

- Add rate limiting, email verification, and password reset (roadmap).
- Consider access-token revocation (roadmap).
