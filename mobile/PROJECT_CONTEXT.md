# Tap2Print Mobile — Persistent Project Context

> Last updated: 2026-12-16
> Scope: `mobile/` (Expo dev build, TypeScript, Android). Backend and web exist
> in the same repo. `RULES.md` remains authoritative.

## 1. Source requirements (summary)

From `RULES.md` and the mobile task:
- Extend, do not rewrite working code; never break existing backend/web/shared.
- Reuse `packages/shared` API client, models, pricing/countdown, SSE helpers, Vault.
- Customer mobile mode: scan QR / App Link `/s/{token}`; price estimate, options,
  schedule, upload, tracking/progress, countdown, Delete now, pickup code;
  camera/gallery images -> PDF (crop, reorder, merge) before upload.
- Shopkeeper mode: login with refresh tokens in SecureStore; device registration
  (`platform: ANDROID`); queue via SSE + REST reconcile + FCM wake hint; claim;
  download authorization; store ONLY through the Vault; print through system
  dialog from memory; Confirm/Fail; honor `deleteLocalAfterPrint`; Vault startup
  sweep + daily background `purgeExpired`; reprint (re-download/re-decrypt);
  receipts with UPI QR; scheduled tab; pickup verify.
- Security: FLAG_SECURE on screens showing document content; no share/open-with
  for documents; honest UI copy ("encrypted and auto-deleted").
- Production: signing config, release AAB, Android App Links + documented
  `assetlinks.json`, env API URL, error boundary + Sentry-ready hook, offline
  banner, no cleartext traffic in production.
- Tests: Jest for hooks + claim/print/confirm state machine (lost lease, 409),
  Vault integration with mocked Android keystore, one Maestro/Detox smoke flow.
- Done when tests pass, release AAB builds, and Android shopkeeper + web customer
  flow works end to end against local backend.

## 2. Verified current status

### Completed and verified in code / tests / build
- Expo SDK 58 / React Native 0.88 / React 19.3 / TypeScript 6 project with
  expo-router, `@tap2print/shared` linked via `file:../packages/shared`.
- Customer:
  - Landing screen, manual code/link entry, QR scanner (`expo-camera`).
  - Expo Router routes: `/s/[token]`, `/track/[trackingToken]`, App Links for
    `https://<APP_LINK_HOST>/s/*` and `/track/*` in `app.config.ts`.
  - Public QR info, price estimate (shared `estimatePrice`), copies/color/paper/
    duplex/page range/schedule/label.
  - PDF builder using `pdf-lib`: gallery/camera images normalized to JPEG,
    symmetric inset crop (0–20% presets) via `expo-image-manipulator`, reorder,
    remove, PDF import/merge, page count; upload via presigned URL.
  - Pickup code in SecureStore, tracking poll every 5s, status/timeline,
    countdown, Delete now (blocked while PRINTING), deleted proof.
- Shopkeeper:
  - Login/register, refresh token in `expo-secure-store`, access token memory
    only (`SecureRefreshStorage` + `TokenManager`).
  - Shop list/create, shop context, device ensure/register with `platform:
    "ANDROID"`, FCM token attached on first registration, heartbeat.
  - Queue SSE using `expo/fetch` streaming + auth header + `Last-Event-ID` +
    backoff + shared `realtimeReducer`; REST reconcile; FCM listener triggers
    reconcile (`useFcmWakeup`).
  - Claim -> download authorization -> Vault store -> openForPrint -> in-memory
    Android print -> Confirm/Fail state machine (`ClaimPrintFlow`) with
    idempotency keys, lease extension, lost-lease / 409 handling, retryConfirm.
  - `deleteLocalAfterPrint` purge after PRINTED; reprint flow; receipts page with
    UPI QR; scheduled cancel; failed requeue/cancel; pickup verification;
    devices revoke; settings update; shop QR display with countdown/regenerate.
- Vault:
  - Shared `EncryptedVault`; mobile `NobleCrypto` (AES-256-GCM + SHA-256 via
    `@noble/*`, CSPRNG via `expo-crypto`).
  - `SecureStoreKeyStore`: master key + wrapped job keys in SecureStore (Android
    Keystore), no unwrapped key on disk.
  - `ExpoVaultFileSystem`: ciphertext files under `document/tap2print-vault`,
    native `FileHandle` streaming writes, list/rename/secureDelete.
  - Startup `sweepOnStartup()` (includes `purgeExpired`) in root layout; daily
    `expo-background-task` task.
- Printing/security:
  - Local Expo module `modules/memory-print` (Kotlin `PrintDocumentAdapter`
    from in-memory byte array; base64 bridge only). No file/share/open-with.
  - `ClaimPrintDialog` calls `expo-screen-capture.preventScreenCaptureAsync()`
    while open (FLAG_SECURE) and allows on close.
  - No document preview screen; only system print preview can render content.
- Production wiring:
  - `app.config.ts`: env-based API URL (`EXPO_PUBLIC_API_BASE_URL`), App Link
    host (`APP_LINK_HOST`), `APP_ENV`, optional `GOOGLE_SERVICES_JSON`, debug
    cleartext override vs production `usesCleartextTraffic=false`.
  - `plugins/withAndroidReleaseSigning.js`: activates release signing from
    ignored `android/keystore.properties` only when present; leaves EAS signing
    alone otherwise.
  - `eas.json` profiles dev/preview/production (production AAB), package
    `com.pulkit.tap2print`, `scheme: tap2print`.
  - `ErrorBoundary`, `monitoring.ts` Sentry seam (`setErrorReporter`),
    `OfflineBanner` via NetInfo.
  - Docs: `mobile/README.md`, `docs/08-mobile-android.md` (assetlinks JSON +
    nginx snippet), `infra/nginx/assetlinks.json.example`.
- Tests (verified on 2026-12-16, re-run this session):
  - `npx tsc --noEmit` -> exit 0.
  - `npx jest --runInBand` -> 3 suites, 11 tests passed:
    - `__tests__/claimFlow.test.ts`: happy path, lost lease, claim 409, confirm 409.
    - `__tests__/useCountdown.test.tsx`: ticking + expiry.
    - `__tests__/vault.integration.test.ts`: SecureStore mocked, roundtrip,
      checksum mismatch, expiry sweep, tamper, purge.
  - `.maestro/smoke.yaml` exists but has NOT been executed with Maestro.
- Release build (verified earlier, file preserved):
  - `APP_ENV=production npx expo prebuild --clean --platform android --no-install`
  - `JAVA_HOME=/Applications/Android Studio.app/Contents/jbr/Contents/Home ./android/gradlew -p android bundleRelease --no-daemon`
  - Result: `BUILD SUCCESSFUL in 19m 54s`; AAB at
    `mobile/android/app/build/outputs/bundle/release/app-release.aab` (~69 MB).
  - Build used a locally generated ignored upload keystore via
    `android/keystore.properties`; do not commit it. `android/` itself is
    gitignored (`mobile/.gitignore`).
  - This session regenerated `android/` as a **development** prebuild
    (`APP_ENV=development`, cleartext=true) for E2E, then restored the ignored
    test keystore/properties and copied the verified AAB back to the build
    output path. Re-run a production prebuild before rebuilding the AAB.
- Runtime E2E verification (2026-12-16, Android emulator `Medium_Phone` + web
  customer at Vite + backend on `:8090` with Docker MongoDB/MinIO):
  - `assembleDebug` succeeded on the dev prebuild (`BUILD SUCCESSFUL in 6m 48s`,
    debug APK installed; downloaded dependencies/transforms had to be cleared
    for disk space and will be regenerated on the next Gradle build).
  - Mobile: registered/login persisted in SecureStore; created shop `E2EShop`
    (`deleteLocalAfterPrint=true`); device registered as `ANDROID`
    (`sdk_gphone64_arm64`); SSE queue updated live when web customer uploaded
    `one-page.pdf`; claim -> download -> encrypted Vault store reached
    "Print now"; `memory-print` opened the Android system print dialog showing
    "Page 1 of 1" from memory; after dismissing the dialog, "Confirm printed"
    created receipt `R-000001`; Vault directory was empty after confirm
    (`run-as ... ls files/tap2print-vault`); pickup verification accepted code
    `906911`; settings UPI ID save was verified through the API
    (`reports UPI ID e2eshop@upi` and receipt `upiUri` in
    `GET /shops/{id}/receipts`).
  - Web customer (`http://127.0.0.1:5173` proxied to backend): QR page upload,
    tracking page progressed Queued -> Printed via polling, pickup code shown.
  - Observed during E2E: first claim failed with "The download failed its
    integrity check" because the presigned URL pointed at host
    `http://localhost:9000` (unreachable from emulator); `adb reverse tcp:9000
    tcp:9000` fixed it. Also pressing Android back from the print system dialog
    closed the app's `ClaimPrintDialog` and left the job `PRINTING` until lease
    expiry (we requeued via API); the modal currently treats hardware back as
    close while a claim is active.
- Cleanup done this session:
  - Removed `mobile/modules/memory-print/android/build/`, template
    `.claude/settings.json`, `.DS_Store`; added ignore rules for
    `modules/**/android/build/` and `modules/**/android/.gradle/`.
  - Updated `docs/08-mobile-android.md` build-status paragraphs, E2E notes, and
    `mobile/README.md` local run notes (env vars for prebuild + Metro, MinIO
    `adb reverse`).

### Partially implemented / not yet verified at runtime
- Android customer UI flow NOT runtime-verified: camera scanning, gallery/camera
  PDF builder (crop/reorder/merge), mobile upload, tracking poll/Delete now and
  pickup display were not exercised on the emulator (web customer upload and
  tracking were verified end-to-end instead).
- Maestro is NOT installed and `.maestro/smoke.yaml` has not been executed; the
  landing/login/register headings were verified manually with adb/uiautomator.
- FLAG_SECURE (`preventScreenCaptureAsync`) was not verified with a runtime
  `dumpsys` check; system print dialog opened successfully from `memory-print`.
- Vault startup sweep and daily `expo-background-task` were not separately
  observed at runtime; store/encrypt/purge were exercised through the real flow.
- Mobile receipts UI with a configured UPI ID was not re-opened after the
  emulator hung (Docker restart); API verified `upiId` saved and receipt
  `upiUri` generated. QR screen and device-revoke / failed-requeue / scheduled
  cancel / reprint screens were not exercised at runtime.
- Hardware back while `ClaimPrintDialog` holds a claim exits the modal and
  leaves the job `PRINTING` until lease expiry; no guard/requeue-on-close yet.
- FCM: mobile requests permission, obtains device token (best effort), registers
  it on device creation, and handles data-only wake hints. No
  `google-services.json` exists; FCM token/handling not tested. Backend only
  stores `pushToken`; it does NOT send FCM messages yet.
- Push token rotation: no device PATCH endpoint; a rotated token is not updated
  on the existing device row (documented limitation).
- Customer push is not implemented (anonymous uploads have no device/token
  registration); tracking uses 5s polling.
- Local AAB is signed by a test upload keystore, not a production/Play key.
  `eas build` has NOT been run (requires Expo login/credentials).
- `expo-print` is installed but unused; printing uses `memory-print`.

### Pending / cleanup
- Install Maestro and run `.maestro/smoke.yaml`; add/execute E2E steps for the
  Android customer upload and shopkeeper pickup/receipts screens.
- Consider guarding `ClaimPrintDialog` against hardware back/dismiss while
  claimed/printing (or auto-reporting failure/requeue) and add a Jest test for
  the close-during-claim path.
- `docs/08-mobile-android.md` mentions test knobs; verify them during real E2E.
- Backend `PUBLIC_BASE_URL`/App Link host and assetlinks SHA-256 must be set for
  real App Links. Current host default is placeholder `tap2print.example.com`.
- Current generated `android/` is the dev prebuild (cleartext=true, API URL
  `http://10.0.2.2:8090`). Re-run production prebuild before rebuilding the AAB;
  no dev APK is stored in the repo (build output is gitignored).
- No production CI script was added for mobile; commands are documented.

## 3. Architecture and technical decisions

- **Expo managed + dev build**: native modules require `expo prebuild`; app
  cannot run in Expo Go. Local module autolinking is configured via
  `package.json` -> `expo.autolinking.nativeModulesDir: "./modules"` and
  `modules/memory-print/expo-module.config.json`.
- **Monorepo Metro**: `metro.config.js` watches workspace root, adds root +
  mobile `node_modules`, enables symlinks. Do NOT set
  `resolver.disableHierarchicalLookup = true`; it broke Expo nested deps
  (`expo-asset`, etc.). `@expo/metro-runtime` is required by expo-router entry.
- **Shared package**: imported as `@tap2print/shared`; Jest maps it to
  `../packages/shared/src/index.ts` and adds `<rootDir>/node_modules` to
  `modulePaths` (shared files resolve Babel runtime from mobile).
- **Auth storage**: `RefreshStorage` is synchronous but SecureStore is async;
  `SecureRefreshStorage` mirrors the token in memory, hydrates once
  (`storageReady`), and persists asynchronously. AuthProvider waits for
  hydration before refresh. Only refresh token is persisted.
- **Device registration**: `ensureDevice` stores a per-shop device id in
  SecureStore, reuses/harden heartbeats an unrevoked device, otherwise registers
  `platform: ANDROID` with a best-effort FCM token. `ensureDevice` is deduped
  per shop in memory.
- **SSE**: React Native global fetch lacks streaming; `useShopEvents` uses
  `expo/fetch` with `Authorization` + `Last-Event-ID`, shared `readSseStream`,
  `parseShopEvent`, `realtimeReducer`, `reconnectDelay`. Events are hints only;
  callback invalidates React Query jobs/receipts/devices. A gap triggers
  reconcile.
- **Claim/print/confirm**: `ClaimPrintFlow` is an injectable state machine
  (api, vault, printer, download, idempotency). 409 claim ->
  `CLAIM_CONFLICT`; 409 extend-lease -> `LEASE_LOST` (never calls complete);
  409 complete -> `CONFIRM_CONFLICT`; transient complete errors can be retried
  with the same idempotency key via `retryConfirm`. Local copy is purged on
  confirm only when `deleteLocalAfterPrint`; failure reporting purges and
  requeues. `openForPrint()` bytes are zeroed after printing.
- **Vault**: shared encrypted format. Mobile implements `Crypto` with `@noble`
  because Hermes lacks `crypto.subtle`; randomness from `expo-crypto`. KeyStore
  keeps master key and per-job wrapped data keys in SecureStore keyed by opaque
  job id; an index key stores job ids. FileSystem uses new expo-file-system
  `File`/`Directory`/`FileHandle` APIs. `secureDelete` overwrites then deletes;
  startup sweep runs on every launch; background task minimum interval 1440 min.
- **Print from memory**: no file or plaintext persistence. JS base64-encodes
  openForPrint output and passes to Kotlin module, which uses
  `PrintManager` + `PrintDocumentAdapter` writing bytes to the print spooler
  destination. FLAG_SECURE is enabled only while `ClaimPrintDialog` is open.
- **PDF builder**: images normalized to JPEG; crop is symmetric inset from the
  original source URI; pages kept in user order; PDFs merged via `pdf-lib`
  copyPages. All in memory; generated filename is `tap2print-<timestamp>.pdf`
  so original filenames are not sent to the shop.
- **Production network**: `APP_ENV=production` makes `expo-build-properties` set
  `usesCleartextTraffic=false`; debug manifest override (`src/debug/
  AndroidManifest.xml`) allows cleartext for local backend. Main manifest in
  current generated android has false.
- **Signing**: `eas.json` production profile builds AAB; local gradle uses
  `android/keystore.properties` via config plugin. `keystore.properties.example`
  is tracked at mobile root; ignored `android/keystore.properties` currently
  exists locally with a test keystore.
- **Honest security copy**: landing/upload copy says "encrypted and
  auto-deleted"; docs explain limitations (compromised OS, RAM, spooler,
  offline metadata leakage).

## 4. Key files and folders

```
mobile/
  app/
    _layout.tsx                 providers, startup sweep, daily task, push import
    index.tsx                   landing + manual code entry
    scan.tsx                    camera QR scanner
    login.tsx                   shopkeeper login/register
    shops.tsx                   shop picker/create + sign out
    s/[token].tsx               customer upload + PDF builder UI
    track/[trackingToken].tsx   tracking, countdown, Delete now, pickup code
    shop/[shopId]/_layout.tsx   auth guard + ShopProvider + nav + live status
    shop/[shopId]/queue.tsx     QUEUED/PRINTING list + ClaimPrintDialog
    shop/[shopId]/scheduled.tsx scheduled list + cancel
    shop/[shopId]/printed.tsx   PRINTED list + reprint dialog
    shop/[shopId]/failed.tsx    PRINT_FAILED requeue/cancel
    shop/[shopId]/receipts.tsx  receipts + UPI QR
    shop/[shopId]/pickup.tsx    pickup code verification
    shop/[shopId]/devices.tsx   device list/revoke
    shop/[shopId]/settings.tsx  shop settings incl deleteLocalAfterPrint
    shop/[shopId]/qr.tsx        shop QR display/regenerate
  src/
    config.ts                   API_BASE_URL, APP_LINK_HOST, env, SENTRY_DSN
    api/client.ts               shared API + SecureRefreshStorage + storageReady
    auth/AuthProvider.tsx       auth state, login/register/logout
    shop/ShopContext.tsx        shop query, device ensure, SSE + FCM reconcile
    hooks/useShopEvents.ts      expo/fetch SSE + retry/backoff
    hooks/useCountdown.ts
    print/claimFlow.ts          ClaimPrintFlow state machine
    print/useClaimPrintFlow.ts  React hook wrapper
    print/printer.ts            systemPrinter -> memory-print module
    print/... (memory-print in modules/)
    vault/                      crypto.ts, keystore.ts, filesystem.ts, index.ts, maintenance.ts
    lib/                        pdfBuilder, images, readBytes, upload, device,
                                idempotency, pickup, qr, format, monitoring,
                                queryClient, base64
    notifications/push.ts       notification handler, FCM token, wake listener
    components/                 ui.tsx, ClaimPrintDialog, JobCard, PriceSummary,
                                ErrorBoundary, OfflineBanner
  modules/memory-print/
    expo-module.config.json, package.json, index.ts
    android/src/main/java/expo/modules/memoryprint/MemoryPrintModule.kt
  plugins/withAndroidReleaseSigning.js
  __tests__/                    claimFlow, useCountdown, vault.integration
  app.config.ts                 Expo config, App Links, plugins, env
  eas.json                      dev/preview/production (AAB)
  metro.config.js, jest.config.js, jest.setup.ts, tsconfig.json
  .env.example, .nvmrc, .maestro/smoke.yaml
  README.md
docs/08-mobile-android.md
infra/nginx/assetlinks.json.example
```

### API usage (via shared `Tap2PrintApi`)
- `auth.login/register/logout`
- `shops.mine/get/create/updateSettings`
- `devices.register/list/heartbeat/revoke`
- `qr.create/revoke`
- `jobs.list/claim/downloadAuthorization/verifyPickup/cancel/requeue`
- `attempts.complete/fail/extendLease/reprint`
- `receipts.listForShop`
- `publicApi.qrInfo/createUpload/completeUpload/track/deleteDocument`
- Direct SSE: `GET /api/v1/shops/{id}/events/stream?since=...`
- Shared helpers: `estimatePrice`, `formatInrMinor`, `computeCountdown`,
  `formatCountdown`, SSE parser/reducer, `EncryptedVault`, `TokenManager`.

### Important dependencies
- Expo 58.1.3, RN 0.88.2, React 19.3.0, expo-router 58.1.0, TS ~6.0.3.
- Native/Expo: expo-camera, expo-image-picker, expo-document-picker,
  expo-image-manipulator, expo-file-system, expo-print (unused), expo-secure-store,
  expo-notifications, expo-device, expo-background-task, expo-task-manager,
  expo-screen-capture, expo-crypto, expo-build-properties, expo-dev-client,
  @expo/metro-runtime, @react-native-community/netinfo,
  @react-native-community/datetimepicker, react-native-svg,
  react-native-qrcode-svg.
- JS: @noble/ciphers, @noble/hashes, pdf-lib, base64-js,
  @tanstack/react-query, @tap2print/shared.
- Tests: jest-expo, jest 29, @react-native/jest-preset, @testing-library/react-native 14,
  react-test-renderer, @types/jest/node.

## 5. Build/test status and blockers

- Typecheck: PASS (`npx tsc --noEmit`, exit 0).
- Jest: PASS (3 suites, 11 tests).
- Gradle release AAB: PASS previously; file restored at
  `mobile/android/app/build/outputs/bundle/release/app-release.aab` (69 MB,
  built with production prebuild + local test signing config).
- Gradle debug APK: PASS this session (`assembleDebug`, 6m 48s) on development
  prebuild; installed and run on emulator `Medium_Phone`.
- Local E2E: CORE FLOW PASSED (mobile shopkeeper + web customer against backend
  `:8090`, Docker Mongo/MinIO). See section 2 for exact verified steps and the
  two E2E findings (MinIO URL reachability, hardware back during claim).
- `eas build`: NOT run (needs Expo account/credentials).
- Remaining blockers:
  - Maestro CLI not installed; `.maestro/smoke.yaml` not run.
  - Emulator hung after Docker Desktop restart near end of session; emulator
    userdata was wiped once for disk space, so app login state/device data on
    emulator is not preserved (backend data remains in Mongo/MinIO).
  - Ports 8080, 8081, 8082 are occupied by Python `http.server` processes;
    previous backend is running on `:8090` (log `/private/tmp/tap2print-backend.log`).
  - Docker Desktop must be running for Mongo/MinIO; it was restarted this
    session and containers `tap2print-mongo`/`tap2print-minio` are up.
  - No Firebase `google-services.json`; backend has no FCM sender.
  - Presigned MinIO URLs use `localhost:9000`; emulator needs
    `adb reverse tcp:9000 tcp:9000` (or a reachable `S3_ENDPOINT`).
- Environment notes:
  - Node v23.11.0 is in PATH (Expo 58 warns unsupported); `.nvmrc` says 22.
  - JDK 21 JBR used for Gradle:
    `/Applications/Android Studio.app/Contents/jbr/Contents/Home`.
  - NDK `27.1.12297006` at `~/Library/Android/sdk/ndk/27.1.12297006`.
  - Android Build-Tools 36/37 and Platform 37 installed by Gradle.
  - Disk was constrained; deleted AVD `userdata-qemu.img.qcow2` and
    `~/.gradle/caches/9.4.1/transforms` to free ~7 GB. The next Gradle build
    will re-download/regenerate transforms. Docker builder cache could not be
    pruned because Docker Desktop had stopped; retry when needed.
  - `git status` shows `mobile/` wholly untracked; no commits made.

## 6. Immediate next steps

1. Guard `ClaimPrintDialog` hardware back/dismiss while a claim is active
   (confirm prompt or report failure + requeue) and add a Jest test for
   close-during-claim; also consider a clearer message for download-network
   failures vs checksum failures.
2. Install Maestro and run `.maestro/smoke.yaml`; extend it (or add a second
   flow) to cover mobile customer QR/upload and shopkeeper pickup/receipts.
3. Runtime-test Android customer mobile path: camera/gallery PDF builder,
   upload, tracking, Delete now, pickup code; test reprint/requeue/scheduled
   cancel/device revoke and mobile receipts UPI QR render.
4. Verify FLAG_SECURE with `dumpsys` while the print dialog is open, and confirm
   Vault startup sweep + daily background task behavior on device.
5. Configure Firebase (`google-services.json` or `GOOGLE_SERVICES_JSON`) and
   test FCM token registration; implement/coordinate backend data-only sender
   (`jobId`, `status`, optional `shopId` only).
6. Configure EAS credentials and run `eas build -p android --profile production`
   (or rebuild local AAB with production prebuild + real upload/Play keystore).
   Update assetlinks SHA-256 and `APP_LINK_HOST`/`PUBLIC_BASE_URL` for real host.
7. Revisit known limitations: push-token rotation endpoint/update, customer push,
   freeform crop/PDF crop, and broader test coverage for SSE/screens.
