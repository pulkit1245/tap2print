# Mobile Android client (Expo dev build)

> Status: implemented in `mobile/`. Verified on 2026-12-16 with
> `npm run typecheck`, `npm test`, a local release AAB build (`bundleRelease`),
> and an Android emulator + web customer end-to-end flow (register/login, shop
> and device registration, QR upload, SSE queue, claim, download, encrypted
> Vault store, in-memory system print dialog, confirm, receipt, local purge,
> pickup verification, and web tracking). See section 6 for build commands.

## 1. Scope

Customer mode:

- Scan a shop QR or open `/s/{token}` (App Link or `tap2print://` deep link).
- Camera/gallery photos are normalized to JPEG with `expo-image-manipulator`
  (with reorder, remove, symmetric inset crop); PDFs keep their page count.
  Office/text files (`.docx`, `.doc`, `.odt`, `.rtf`, `.pptx`, `.xlsx`, `.txt`)
  are uploaded as raw ordered parts and converted/merged server-side into one
  PDF with one page count, price, and pickup code. Single PDFs still use the
  original single-object upload flow.
- Public price estimate (or "pending conversion" when office/text page counts
  are unknown until the server converts), options, schedule, per-item upload
  status, tracking, countdown, Delete now, and the one-time pickup code.
- Tracking shows a Pay section: exact amount due, **Pay by cash** (counter
  instruction, method `CASH`), **Pay by UPI** (server-built `upi://pay` link
  opened via `expo-linking` / app chooser, Copy UPI ID, "I have paid" modal with
  optional UTR/last 4 digits -> `PENDING_VERIFICATION`, pending/paid state with
  method, reference, and paid time).
- `src/lib/pdfBuilder.ts` still reads local PDF page counts with `pdf-lib`.

Shopkeeper mode:

- Login/register with refresh tokens in `expo-secure-store`; access tokens stay
  in memory (`src/api/client.ts`).
- Device registration uses `platform: "ANDROID"` and the FCM token.
- Queue uses authenticated SSE + REST reconcile (`src/hooks/useShopEvents.ts`)
  and accepts FCM wake-up hints (`useFcmWakeup`).
- Claim, download authorization, encrypted Vault store, in-memory print, then
  Confirm/Fail (`src/print/claimFlow.ts`).
- `deleteLocalAfterPrint` purges the Vault item after `PRINTED`.
- Reprint re-downloads, re-encrypts locally, prints, and creates a REPRINT
  receipt. Queue, Printed, and Receipts cards show payment status/method badges
  (`Unpaid`, `Pending check`, `Paid`) with one-tap Mark Paid (Cash/UPI) or Reset
  payment; receipts hide the UPI QR once paid. Settings edits `upiId`,
  `upiPayeeName`, `acceptsCash`, and `acceptsUpi`. Scheduled and pickup
  verification screens are included.

## 2. Vault on Android

- `src/vault/crypto.ts`: AES-256-GCM and SHA-256 via audited `@noble` primitives
  (Hermes has no `crypto.subtle`); randomness comes from `expo-crypto`.
- `src/vault/keystore.ts`: master key and wrapped per-job data keys live in
  SecureStore (Android Keystore). No unwrapped key is written to disk.
- `src/vault/filesystem.ts`: ciphertext files under
  `document/tap2print-vault`, streamed through native `FileHandle` writes;
  delete overwrites with zeros first when possible.
- `src/vault/maintenance.ts`: `sweepOnStartup()` (also `purgeExpired`) on app
  start, and a daily `expo-background-task` sweep.

## 3. Print path and FLAG_SECURE

`modules/memory-print` is a local Expo module. It decodes the Vault plaintext
from base64 and feeds a `PrintDocumentAdapter` backed by a `ByteArray`; it never
writes a file and exposes no share/open-with intent. `ClaimPrintDialog` calls
`expo-screen-capture.preventScreenCaptureAsync()` while the print flow is open
so Android sets `FLAG_SECURE` on the screen that can show document content.

The app has no PDF preview screen, no share sheet, and no document open-with
intent. The system print preview is the only place content can be rendered.

## 4. App Links and assetlinks.json

Set the host in `app.config.ts`:

```bash
APP_LINK_HOST=print.example.com npx expo prebuild --clean --platform android
```

The generated intent filter is:

```
https://print.example.com/s/*
https://print.example.com/track/*
```

Serve this at `https://print.example.com/.well-known/assetlinks.json` (200,
`Content-Type: application/json`, no redirect). Replace the fingerprint with the
SHA-256 of the **Play/upload/release** certificate (`keytool -list -v -keystore
... -alias <alias>` or `eas credentials`):

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.pulkit.tap2print",
      "sha256_cert_fingerprints": [
        "AA:BB:CC:...:99"
      ]
    }
  }
]
```

Nginx (the backend or the web host must serve this path before the SPA
fallback):

```nginx
location = /.well-known/assetlinks.json {
    default_type application/json;
    add_header Cache-Control "public, max-age=300";
    root /srv/tap2print/well-known;
    try_files /assetlinks.json =404;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

If the shop QR points at the web origin, the app still accepts the scanned
`/s/{token}` URL and routes internally; App Links additionally let Android open
the app when the link is tapped outside the app.

## 5. FCM setup

1. Create a Firebase Android app for `com.pulkit.tap2print`.
2. Put `google-services.json` in `mobile/` (gitignored) or set
   `GOOGLE_SERVICES_JSON` to its path; `app.config.ts` passes it to the build.
3. The first device registration sends the FCM token as `pushToken`.
4. Backend send (not implemented in this repo): send **data-only** messages with
   `jobId`, `status`, and optionally `shopId`. Never send filenames, file
   contents, presigned URLs, checksums, or pickup codes.
5. The app treats a notification as a wake-up hint and reconciles the queue
   through REST/SSE.

Known limitation: there is no device PATCH endpoint, so a rotated FCM token is
only re-registered when a fresh device row is created.

## 6. Production build and signing

`eas.json` has `development`, `preview`, and `production` profiles; production
builds an AAB and increments the remote version. `eas build -p android --profile
production` manages the release keystore.

For local Gradle, copy `mobile/keystore.properties.example` to
`mobile/android/keystore.properties`, point `storeFile` at the upload keystore,
and run `APP_ENV=production npx expo prebuild --clean --platform android`
followed by `./gradlew bundleRelease`. The plugin
`plugins/withAndroidReleaseSigning.js` activates that config only when the
properties file exists.

Production networking: `APP_ENV=production` sets
`android:usesCleartextTraffic="false"` through `expo-build-properties`. Debug
builds have a `src/debug/AndroidManifest.xml` override that permits cleartext
for the local backend only.

Local E2E notes:

- Export `EXPO_PUBLIC_API_BASE_URL` before both `expo prebuild` and
  `expo start`; Metro inlines `EXPO_PUBLIC_*` into the JS bundle.
- Presigned download URLs use the backend's configured `S3_ENDPOINT`; for local
  MinIO on `http://localhost:9000`, run `adb reverse tcp:9000 tcp:9000` or use an
  endpoint the emulator can reach.
- The `.maestro/smoke.yaml` flow has not been run with Maestro yet; its landing
  and auth steps were exercised manually on the emulator.

## 7. Error handling, offline, Sentry hook

- `src/components/ErrorBoundary.tsx` catches render failures and reports through
  `src/lib/monitoring.ts`.
- `reportError`/`setErrorReporter` is the Sentry seam; install
  `@sentry/react-native`, call `Sentry.init` and
  `setErrorReporter(Sentry.captureException)` inside `initMonitoring()`.
- `OfflineBanner` uses `@react-native-community/netinfo`.

## 8. Tests

- `__tests__/claimFlow.test.ts`: happy claim/print/confirm, lost lease, claim
  409, completion 409.
- `__tests__/useCountdown.test.tsx`: hook ticking and expiry.
- `__tests__/vault.integration.test.ts`: `EncryptedVault` + SecureStore-backed
  `KeyStore` with Expo SecureStore mocked, checksum mismatch, tamper detection,
  expiry sweep, purge.
- `.maestro/smoke.yaml`: launch, landing, shopkeeper login/register smoke flow.

## 9. Assumptions and limitations

- The Android shopkeeper flow is the primary mobile target; iOS is generated but
  not exercised.
- Customer push is not implemented because anonymous uploads have no device
  registration endpoint/token. Tracking polls every 5 seconds.
- The backend stores `pushToken` but does not send FCM yet.
- Crop is a symmetric inset (0–20%) rather than a freeform gesture crop; PDF
  page-level crop is not implemented.
- `expo-print` is installed as a fallback reference, but printing uses the local
  memory-print module so plaintext never becomes a file.
- Device token rotation needs a future device update endpoint.
- A local release AAB build has been verified (`BUILD SUCCESSFUL`, ~69 MB at
  `android/app/build/outputs/bundle/release/app-release.aab`) using production
  prebuild (`APP_ENV=production`) and a local ignored test upload keystore. A
  Play Store release still needs the real upload key or `eas build` credentials.
  Local E2E needs a development prebuild (cleartext allowed for the local
  backend) and a running backend/Mongo/MinIO.
