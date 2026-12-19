# Phase 3 - Shops (Task 2)

> Status: Implemented / Verified.
> Date: 2026-12-15.
> Verified by: `cd backend && ./mvnw test` (green).

## Goal

Introduce the shop aggregate: ownership, staff membership, configurable print settings, and
shop-scoped authorization that never trusts client-supplied IDs.

## Scope delivered

### `shops` collection

`Shop`:

- `id`, `name`, `address`, `phone`, `timezone` (default `Asia/Kolkata`), `settings`, `members`,
  `subscriptionStatus` (`TRIAL`), `createdAt`, `updatedAt`, `@Version`.
- Index `members.userId`.
- Embedded `ShopSettings` and `ShopMember`.

`ShopSettings` defaults: `["A4"]`, 200 paise BW, 1000 paise color, 0% duplex discount, 25 MB max
file (hard cap 50), 200 pages/job, null UPI id, delete local after print true.

`ShopMember`: `userId`, `role` (`OWNER`/`STAFF`), `status` (`ACTIVE`/`REMOVED`), `addedAt`.

### Authorization

`ShopAccessService`:

- `requireMember(shopId, userId)` -> shop if the user has an `ACTIVE` membership.
- `requireOwner(shopId, userId)` -> shop if the user is an `ACTIVE` OWNER.
- Both throw the same `ForbiddenException("Access denied")` for missing shops and non-members.

### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/v1/shops` | SHOPKEEPER only; creator becomes OWNER |
| GET | `/api/v1/shops/mine` | Paginated shops with active membership |
| GET | `/api/v1/shops/{id}` | Active member read |
| PATCH | `/api/v1/shops/{id}/settings` | OWNER; partial, validated update |
| POST | `/api/v1/shops/{id}/members` | OWNER; add SHOPKEEPER as STAFF |
| DELETE | `/api/v1/shops/{id}/members/{userId}` | OWNER; soft-remove; last owner protected |

### Business rules

- Only global `SHOPKEEPER` + `ACTIVE` users can create shops.
- Timezone is validated; blank/omitted -> `Asia/Kolkata`.
- Settings update ranges: prices `>= 0`, duplex `0..50`, max file `1..50`, max pages `>= 1`, UPI id
  `<= 100`, paper sizes non-empty when supplied.
- Add member: target must exist, be `SHOPKEEPER`, and `ACTIVE`; duplicate active membership -> 409;
  a `REMOVED` member is reactivated as `STAFF`.
- Remove member: soft delete; removing the last active OWNER -> 400.
- Shop-scoped reads use `ShopAccessService`; no client-supplied user id is trusted.

## Files

- `shops/Shop.java`, `ShopSettings.java`, `ShopMember.java`
- `shops/ShopMemberRole.java`, `MemberStatus.java`, `SubscriptionStatus.java`
- `shops/ShopRepository.java`, `ShopAccessService.java`, `ShopService.java`, `ShopController.java`
- `shops/dto/*`
- `test/.../shops/ShopAuthorizationTest.java`

## Data model / indexes

- `shops.members.userId` index for "my shops".
- Optimistic locking via `@Version`.
- Soft membership state (`status`) instead of deleting entries.

## Decisions and assumptions

- Two role dimensions: global `Role` vs shop `ShopMemberRole` (ADR-011).
- Soft membership removal to preserve history and support reactivation (ADR-012).
- `PageResponse` envelope for lists (ADR-013).
- Missing non-owned shop returns 403, not 404 (ADR-004).

## Tests and verification

`ShopAuthorizationTest` (6):

- customer 403 on create
- second user 403 on read
- STAFF 403 on settings
- last owner cannot be removed (400)
- invalid settings 400
- owner adds then removes STAFF; removed STAFF can no longer read

Result: green.

## Follow-ups

- Shop update/delete, ownership transfer, multiple owners, invite flow.
- Subscription state machine and billing (Part D).
- Consider paginating or bounding member lists for very large shops.
