# Tap2Print — Project Overview

> Status: **Backend, web, mobile, and shared packages implemented through Phase 10**
> Last verified: 2026-12-19, `cd backend && ./mvnw test` -> 195 tests, 0 failures, 0 errors,
> 2 skipped; shared 46, web 19, mobile 22 tests passed.

## 1. What Tap2Print is

Tap2Print is QR-based printing for local print shops.

- A shop displays a QR code.
- A customer scans it and uploads a PDF **without creating an account**.
- Every authorized shopkeeper device sees one server-authoritative print queue.
- A shop device downloads the file, prints it, and confirms completion.
- Receipts are kept forever.
- Uploaded documents (cloud and local) are deleted 24 hours after upload.
- Local copies are always stored encrypted.

The repository now contains the Spring Boot backend (auth, shops, devices, QR uploads,
server-side LibreOffice conversion/merge, printing queue/claims/receipts, retention/audit/events,
cash/UPI payments), the React web console, the Expo mobile app, and the shared TypeScript package.

## 2. Current scope boundary

Part A deliberately stops before file handling. Implemented now:

| Domain | Status |
| --- | --- |
| Users + registration/login | Implemented / Verified |
| Access tokens (JWT) + refresh token rotation | Implemented / Verified |
| CORS | Implemented / Verified |
| Shops, membership, settings, subscriptions (TRIAL only) | Implemented / Verified |
| Devices, heartbeat, revocation, device access guard | Implemented / Verified |
| Documentation | Implemented / Verified (this folder) |

Explicitly **out of scope for Part A**: QR generation, PDF upload/download, storage (S3/local),
encryption, print jobs/queue/claims/attempts/reprints, payments, receipts, notifications, clients.

## 3. Technology stack

| Layer | Technology | Version / note |
| --- | --- | --- |
| Language | Java | 21 (project target) |
| Framework | Spring Boot | 4.1.1 |
| Web | Spring MVC (`spring-boot-starter-webmvc`) | Boot 4 starter naming |
| Security | Spring Security | 7.x via Boot 4.1.1 |
| Persistence | Spring Data MongoDB | 5.1.1 via Boot 4.1.1 |
| Database | MongoDB | 7 (single-node replica set `rs0`) |
| JWT | jjwt (api/impl/jackson) | 0.12.6, HS256 |
| JSON | Jackson 3 (`tools.jackson.databind.ObjectMapper`) | Boot 4 default |
| Build | Maven Wrapper | distribution 3.9.11 |
| Validation | Jakarta Bean Validation | via `spring-boot-starter-validation` |
| Boilerplate | Lombok | `@RequiredArgsConstructor`, `@Builder`, etc. |
| Tests | JUnit 5 + Spring Boot Test + MockMvc + Testcontainers | Testcontainers 2.0.5 |
| JS naming note | Jackson 3 package is `tools.jackson.*`, not `com.fasterxml.jackson.*` | important when importing |

## 4. Repository layout (actual, not aspirational)

```
tap2print/
├── README.md                     # empty at the time of this audit
├── RULES.md                      # project-wide engineering rules (authoritative)
├── AGENTS.md                     # short maintenance/entry guide for AI agents
├── docs/                         # this documentation
├── backend/                      # the only implemented application
│   ├── pom.xml
│   ├── mvnw, mvnw.cmd
│   ├── .mvn/wrapper/maven-wrapper.properties   # restored (was missing)
│   └── src/
│       ├── main/java/com/pulkit/tap2print/
│       │   ├── Tap2printApplication.java
│       │   ├── common/           # errors, exception handler, clock, security, paging
│       │   ├── users/            # User, Role, UserStatus, repository, /users/me
│       │   ├── auth/             # register/login/refresh/logout, JWT, refresh tokens
│       │   ├── shops/            # Shop aggregate, membership, settings, authz
│       │   └── devices/          # Device, access guard, heartbeat, revocation
│       ├── main/resources/application.yml
│       └── test/java/com/pulkit/tap2print/
│           ├── MongoTestBase.java
│           ├── support/          # MutableClock, TestClockConfig
│           ├── auth/ shops/ devices/  # integration tests
│           └── Tap2printApplicationTests.java
├── infra/
│   └── docker-compose.yml        # single-node MongoDB 7 replica set rs0
└── .github/modernize/            # automated tooling hooks, not application code
```

The monorepo layout described in `RULES.md` (`web/`, `mobile/`, `packages/shared/`) now exists and
is part of the active build and test flow.

## 5. Package-by-feature convention

Code is organized by feature, not by technical layer:

```
com.pulkit.tap2print
├── common      # cross-cutting: ApiError, exceptions, handler, Clock, Security, PageResponse
├── users       # user document + repository + profile endpoint
├── auth        # auth endpoints/services, JWT, refresh tokens
├── shops       # shop aggregate + membership + settings + authorization
└── devices     # device document + access guard + heartbeat/revocation
```

Within a feature: `XController` (thin), `XService` (business rules/authz), `XRepository`,
documents/enums, and `dto/` records. Controllers never return Mongo documents.

## 6. Roles and vocabulary

| Term | Meaning |
| --- | --- |
| `Role.SHOPKEEPER` | Global user role allowed to create a shop; can be added as shop staff |
| `Role.CUSTOMER` | Global user role; cannot create shops; can still call auth/user endpoints |
| `ShopMemberRole.OWNER` | Shop-level role; full control of that shop |
| `ShopMemberRole.STAFF` | Shop-level role; can view shop and devices, cannot change settings/revoke |
| `MemberStatus.ACTIVE` / `REMOVED` | Membership lifecycle; removed members lose access immediately |
| `SubscriptionStatus.TRIAL` | Only subscription status implemented so far |
| `Platform` | Device platform: `WINDOWS`, `ANDROID`, `IOS`, `WEB` |
| `AuthPrincipal` | Authenticated principal: `{ userId, role }` extracted from JWT |
| Shop settings | Paper sizes, per-page prices, duplex discount, file/page limits, UPI id |

## 7. Status snapshot

**Completed and verified (Part A)**

1. Foundation audit and fixes (user model, security, JWT secret validation, test base).
2. Authentication: register, login, JWT access tokens, disabled-user handling.
3. Refresh tokens: opaque 256-bit tokens, SHA-256 storage, rotation, family revocation, logout.
4. CORS configuration with prod wildcard guard.
5. Shops: creation, listing, read, settings, membership add/remove, last-owner protection.
6. Devices: registration, listing, heartbeat, revocation, cross-shop/owner/revoked guard.
7. Documentation (this folder).

**In progress:** none.

**Next:** Part B (document upload/storage and the 24h lifecycle). See
[07-roadmap.md](07-roadmap.md).

## 8. Important project rules (from `RULES.md`)

These are binding and repeated here for visibility:

1. Extend, never rewrite working code. Announce behavior changes.
2. Thin controllers; business rules and authz live in services; return DTOs, never Mongo documents.
3. Every shop-scoped service method starts with `ShopAccessService.requireMember/requireOwner`.
4. Time uses the injected `Clock` and `Instant` in UTC; never `Instant.now()` bare.
5. Money is `long` minor units (paise) with currency INR; never `float`/`double`.
6. Errors map to `ApiError`; never leak stack traces or internals.
7. Use `org.springframework.dao.DuplicateKeyException`, never `com.mongodb`; prefer Lombok
   `@RequiredArgsConstructor`.
8. Never log passwords, tokens, presigned URLs, pickup codes, or file contents.
9. Every queried field has an explicit index in code.
10. Endpoints live under `/api/v1`; use Jakarta validation; lists are paginated (`page`, `size`,
    max 100).
11. Every task ships tests (Testcontainers `mongo:7` replica set, `./mvnw test`); never delete or
    weaken a test.
12. Do not ask questions. Pick the safest option, record it as an assumption, continue.
13. Final chat answers are short; details go in documentation.
