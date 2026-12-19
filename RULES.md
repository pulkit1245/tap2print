
# Tap2Print rules

Product: QR-based printing for local print shops. Shop shows a QR; the customer scans it and uploads a PDF with no account. All authorized shopkeeper devices see one server-authoritative queue. A device downloads, prints, confirms. Receipts are kept forever. Documents (cloud and local) are deleted 24h after upload. Local copies are always stored encrypted.
Stack: Java 21, Spring Boot 3, Maven, MongoDB 7 single-node replica set rs0, package com.pulkit.tap2print (package-by-feature). Web: React+TS+Vite. Mobile: React Native (Expo dev build), Android. Desktop later: Electron. Monorepo: backend/ web/ mobile/ packages/shared/ infra/. Deploy: one EC2, Docker Compose, Nginx, private S3.
Already built, do not break: common (ApiError, NotFound/Conflict/Forbidden/BadRequest/Unauthorized exceptions, GlobalExceptionHandler, ClockConfig, SecurityConfig), users, auth (register, login, JwtService HS256, JwtAuthFilter, AuthPrincipal).
Rules:

1. Extend, never rewrite working code. If you change existing behavior, say so.
2. Thin controllers. Business rules and authz in services. Return DTO records, never Mongo documents.
3. Every shop-scoped service method starts with ShopAccessService.requireMember/requireOwner(shopId, userId). Never trust client ids for authz.
4. Time: injected Clock, Instant UTC. Never Instant.now() bare.
5. Money: long paise + currency INR. Never float/double.
6. Errors: common exceptions -> ApiError. No stack traces or internals leaked.
7. Use org.springframework.dao.DuplicateKeyException (never com.mongodb). Lombok @RequiredArgsConstructor.
8. Never log passwords, tokens, presigned URLs, pickup codes, file contents.
9. Every queried field has an explicit index in code.
10. Endpoints under /api/v1. Jakarta validation. Lists paginated: page, size (max 100).
11. Every task ships tests (Testcontainers mongo:7 replica set, ./mvnw test). Run them, fix failures. Never delete or weaken a test.
12. Do not ask questions. Pick the safest option, record it as an assumption, continue.
13. Final answer, max 15 lines, no full file dumps: files changed, indexes added, new endpoints (table), how to run tests, assumptions, known limitations.
