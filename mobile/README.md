# Tap2Print Android (Expo dev build)

React Native / Expo dev-build client for customer uploads and the shopkeeper
queue. It reuses `../packages/shared` for the API client, pricing/countdown
helpers, SSE parsing, and the encrypted Vault.

## What is here

| Area | Entry point |
| --- | --- |
| Customer scan, upload, tracking | `app/scan.tsx`, `app/s/[token].tsx`, `app/track/[trackingToken].tsx` |
| PDF builder (crop/reorder/merge) | `src/lib/pdfBuilder.ts`, `src/lib/images.ts` |
| Shopkeeper auth + SecureStore refresh token | `src/auth/AuthProvider.tsx`, `src/api/client.ts` |
| Device registration (ANDROID + FCM token) | `src/lib/device.ts`, `src/notifications/push.ts` |
| SSE + reconcile | `src/hooks/useShopEvents.ts` |
| Claim/print/confirm state machine | `src/print/claimFlow.ts`, `src/print/useClaimPrintFlow.ts` |
| Encrypted local Vault | `src/vault/*` (SecureStore key custody + expo-file-system) |
| In-memory system print dialog | `modules/memory-print` (local Expo module) |
| Screens | `app/shop/[shopId]/_layout.tsx` and sibling screens |

## Requirements

- Node 22.13+ or 24.3+ (`.nvmrc` pins 22) and npm.
- JDK 21 for Gradle builds.
- Android SDK + an emulator/device.
- `npx expo prebuild` (or `eas build`) because the app uses native modules and
  cannot run in Expo Go.

## Install and run (local backend)

```bash
cd mobile
npm install --legacy-peer-deps
cp .env.example .env
# Android emulator reaches the host at 10.0.2.2. Keep the env vars exported
# for both prebuild and `expo start`: Metro inlines EXPO_PUBLIC_* at bundle time.
export EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8080
npx expo prebuild --clean --platform android
npx expo run:android
```

If the local backend uses MinIO at `http://localhost:9000`, the emulator cannot
reach `localhost` on the host: either set `S3_ENDPOINT` to a reachable host or
run `adb reverse tcp:9000 tcp:9000` before claiming a job.

Cleartext HTTP is allowed in debug builds only. `APP_ENV=production` (EAS
`production` profile) regenerates the app with `usesCleartextTraffic=false`.

## Tests

```bash
npm test            # Jest: claim/print/confirm state machine, hooks, Vault
npm run typecheck
```

The Maestro smoke flow is `.maestro/smoke.yaml`:

```bash
maestro test .maestro/smoke.yaml
```

## Build a release AAB

EAS (recommended; manages the upload keystore):

```bash
npx eas login
npx eas build -p android --profile production
```

Local Gradle:

```bash
cp keystore.properties.example android/keystore.properties # edit values
# create/download the keystore referenced by storeFile
APP_ENV=production npx expo prebuild --clean --platform android
cd android && ./gradlew bundleRelease
# android/app/build/outputs/bundle/release/app-release.aab
```

`android/keystore.properties` and `*.jks` are gitignored. The config plugin
`plugins/withAndroidReleaseSigning.js` only switches release signing to the
keystore properties when that file exists, leaving EAS cloud signing alone.

## App Links

`app.config.ts` registers `https://<APP_LINK_HOST>/s/*` and `/track/*` with
`autoVerify`. The host must serve `/.well-known/assetlinks.json` with the
release certificate SHA-256. See `docs/08-mobile-android.md` for the exact file
and nginx block.

## FCM

`expo-notifications` obtains the Android device token and `src/lib/device.ts`
sends it to `POST /api/v1/shops/{id}/devices` as `pushToken` when the device is
first registered. Put `google-services.json` at `mobile/google-services.json`
or set `GOOGLE_SERVICES_JSON`; it is gitignored.

Push messages must be data-only with `jobId`, `status`, and optionally
`shopId`. The client never reads or logs filenames, sizes, checksums, URLs, or
document contents from a notification. The backend currently stores the token
but does not yet send FCM messages.

## Honest security copy

The Vault stores only AES-256-GCM ciphertext; keys are wrapped by the Android
Keystore through SecureStore. Screens that can show document content call
`expo-screen-capture` to enable FLAG_SECURE. There is intentionally no share or
open-with path for documents. This cannot make access "impossible" on a
compromised OS, rooted device, malicious printer spooler, or while plaintext is
in RAM, and the UI copy says "encrypted and auto-deleted", not "impossible to
access".
