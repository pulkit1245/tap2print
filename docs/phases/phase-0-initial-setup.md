# Phase 0 - Initial Scaffold

> Status: Implemented / Verified (baseline, later fixed in Phase 1).
> Commit: `73857d8` "Initial setup".
> Date: pre-documentation baseline.

## Goal

Bootstrap the Tap2Print backend: a Spring Boot project with security, MongoDB, validation, JWT
plumbing, infra for a local Mongo replica set, and a test harness.

## Scope delivered

- Maven project `com.pulkit:backend` (parent Spring Boot 4.1.1), Java 21.
- Dependencies: web MVC, security, data MongoDB, validation, actuator, devtools, Lombok, jjwt
  0.12.6, Testcontainers (JUnit + MongoDB), and Boot test starters.
- `Tap2printApplication` entry point.
- `common` package: `ApiError`, `NotFoundException`, `ConflictException`, `ForbiddenException`,
  `BadRequestException`, `UnauthorizedException`, `GlobalExceptionHandler`, `ClockConfig`,
  `SecurityConfig`.
- `users` package: `User`, `Role`, `UserStatus`, `UserRepository`, `UserController`.
- `auth` package: `AuthController`, `AuthService`, `JwtService`, `JwtAuthFilter`, `AuthPrincipal`,
  auth DTOs.
- `infra/docker-compose.yml`: MongoDB 7 with `--replSet rs0`, port 27017, healthcheck that initiates
  the replica set, persistent volume.
- Testcontainers scaffold (`TestcontainersConfiguration`, `TestTap2printApplication`) and a
  context-load test.

## Implementation detail

- `SecurityConfig` was already stateless, CSRF-disabled, public only for `/api/v1/auth/**` and
  `/actuator/health`, and returned `ApiError` JSON for 401/403.
- `AuthService` supported register and login with BCrypt, email normalization, and
  `DuplicateKeyException` handling.
- `JwtService` issued HS256 tokens with `sub` = user id and a `role` claim.
- `JwtAuthFilter` parsed bearer tokens and populated the security context.
- `GlobalExceptionHandler` mapped domain exceptions and bean-validation failures.

## Known defects carried into Phase 1

1. `User` had a duplicate `userStatus` field.
2. Maven wrapper properties file was missing.
3. `spring.data.mongodb.uri` is ignored for the connection in Boot 4.
4. `JwtAuthFilter` could be registered twice.
5. Testcontainers used `mongo:latest` without an explicit replica set.
6. JWT expiry was validated against the system clock, not the injected clock.
7. Access token lifetime was 30 minutes (spec decided 15 in Phase 1).

## Tests and verification

- Baseline `./mvnw test` passed after the Maven wrapper was repaired; the only test was
  `Tap2printApplicationTests.contextLoads`, and it used the scaffold Testcontainers config.

## Follow-ups

All seven defects above were addressed in Phase 1. See
[phase-1-foundation-audit.md](phase-1-foundation-audit.md) and
[../06-bugs-and-decisions.md](../06-bugs-and-decisions.md).
