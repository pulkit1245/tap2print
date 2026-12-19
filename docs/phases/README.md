# Development Phases

Tap2Print is developed in phases. Each file below records one phase: its goal, what was actually
implemented, files touched, schema/API changes, decisions, tests, and remaining follow-ups.

| Phase | Title | Status |
| --- | --- | --- |
| [Phase 0](phase-0-initial-setup.md) | Initial scaffold | Implemented / Verified (baseline) |
| [Phase 1](phase-1-foundation-audit.md) | Foundation audit and auth hardening (Task 0) | Implemented / Verified |
| [Phase 2](phase-2-refresh-tokens-cors.md) | Refresh tokens and CORS (Task 1) | Implemented / Verified |
| [Phase 3](phase-3-shops.md) | Shops (Task 2) | Implemented / Verified |
| [Phase 4](phase-4-devices.md) | Devices (Task 3) | Implemented / Verified |
| [Phase 5](phase-5-documentation.md) | Documentation | Implemented / Verified |
| [Phase 6](phase-6-printing-core.md) | Printing business core (jobs, claims, attempts, receipts) | Implemented / Verified |
| [Phase 8](phase-8-retention-events-audit.md) | 24h retention, audit trail, realtime events | Implemented / Verified |
| [Phase 9](phase-9-multi-file-uploads.md) | Multi-file uploads, images, TXT/DOCX conversion, batch UI | Implemented / Verified |
| [Phase 10](phase-10-payments-libreoffice.md) | Cash/UPI payments and server-side LibreOffice conversion/merge | Implemented / Verified |

## How to add a phase

1. Create `phase-N-short-title.md` using the same headings as the existing phase documents.
2. Add it to the table above.
3. Add a matching entry to `../CHANGELOG.md`.
4. Update the reference docs affected by the change.
5. Mark it **Implemented / Verified** only after `cd backend && ./mvnw test` is green.

## Phase document template

```
# Phase N - Title
> Status:
> Date:
## Goal
## Scope delivered
## Implementation detail
## Files
## Data model / indexes
## API
## Decisions and assumptions
## Tests and verification
## Follow-ups
```
