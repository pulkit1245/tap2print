# Phase 4 - Devices (Task 3)

> Status: Implemented / Verified.
> Date: 2026-12-15.
> Verified by: `cd backend && ./mvnw test` (green).

## Goal

Model the shop devices that will later see and process the print queue, with registration,
liveness (heartbeat), revocation, and a reusable device-access guard for future claim/attempt/reprint
flows.

## Scope delivered

### `devices` collection

`Device`:

- `id`, `shopId` (indexed), `userId`, `platform` (`WINDOWS/ANDROID/IOS/WEB`), `name`, `pushToken`,
  `lastSeenAt`, `createdAt`, `revokedAt`.
- Index `devices.shopId`.

### Access guard

`DeviceAccessService.requireUsable(deviceId, userId, shopId)`:

- Throws the same `403` if the device is missing, revoked, owned by another user, or belongs to
  another shop.
- Returns the device when usable.
- Intended as the single entry point for future claim/attempt/reprint endpoints.

### Endpoints

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/v1/shops/{id}/devices` | Active shop member |
| GET | `/api/v1/shops/{id}/devices` | Active shop member (paginated) |
| POST | `/api/v1/devices/{id}/heartbeat` | Device owner who is still an active member |
| DELETE | `/api/v1/shops/{id}/devices/{deviceId}` | OWNER (soft revoke) |

### Business rules

- Registration assigns the caller as `userId`; `createdAt` and `lastSeenAt` are set to now.
- Listing returns all devices for the shop, including revoked ones, newest first.
- Heartbeat re-validates usability and shop membership, then advances `lastSeenAt`.
- Revocation is OWNER-only, checks the device belongs to the path shop, and sets `revokedAt` once.

## Files

- `devices/Device.java`, `Platform.java`
- `devices/DeviceRepository.java`, `DeviceAccessService.java`, `DeviceService.java`,
  `DeviceController.java`
- `devices/dto/RegisterDeviceRequest.java`, `DeviceResponse.java`
- `test/.../devices/DeviceIntegrationTest.java`

## Data model / indexes

- `devices.shopId` index for listing.
- Soft delete via `revokedAt`; no physical deletes.

## Decisions and assumptions

- Any active member (OWNER or STAFF) may register a device, owned by that user.
- Device list includes revoked devices by default (admin/debug visibility). Revisit before clients
  rely on it.
- `pushToken` is stored now but no notification system exists yet.

## Tests and verification

`DeviceIntegrationTest` (5):

- register + list
- heartbeat updates `lastSeenAt` after clock advance
- revoked device heartbeat -> 403
- cross-shop revoke and cross-user heartbeat -> 403
- non-member registration -> 403

Result: green.

## Follow-ups

- Claim/attempt/reprint endpoints must call `DeviceAccessService.requireUsable`.
- Consider filtering revoked devices or adding a query flag.
- Device rename, push-token refresh, and stale-device cleanup (future).
- Revisit whether `pushToken` should be returned in list responses.
