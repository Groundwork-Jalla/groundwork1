# Groundwork Mobile App (Capacitor 8 — Android & iOS)

Groundwork ships as **one unified mobile app** (`com.tryjalla.groundwork`, **Groundwork**) wrapping the existing React 19 + Vite + React Router SPA (`build/client`) with Capacitor 8.

## What Is Configured in the Repo
- `capacitor.config.ts` — App ID `com.tryjalla.groundwork`, App Name `Groundwork`, `webDir: 'build/client'`, `androidScheme: 'https'`, `iosScheme: 'capacitor'`, Groundwork deep forest green (`#122d2b`) splash & native chrome.
- `android/` & `ios/` — Native Android (Gradle 8.14 / AGP 8.13 / API 36 / JDK 21) and iOS (Swift Package Manager) projects with camera, photo library, and push notification permissions, App Links / Universal Links (`tryjalla.com`, `www.tryjalla.com`), custom scheme (`com.tryjalla.groundwork://`), and Groundwork-branded launcher icons & splash screens.
- `src/lib/mobile/runtime.ts` — Native detection (`isNativeApp`), `apiUrl()`, HTTPS `authCallbackOrigin()`, strict `parseNativeDeepLink()`, and automatic `/api/*` fetch bridge to canonical `https://www.tryjalla.com` (100% inert on web).
- `src/components/mobile/NativeAppBridge.tsx` — Mounted in `src/app/root.tsx`; handles Universal Links (`appUrlOpen`), Android hardware back button, StatusBar light/dark sync, and SplashScreen hide.
- `api/_lib/cors.ts` — Explicit Capacitor origin CORS (`capacitor://localhost`, `https://localhost`) + `OPTIONS` preflight on browser-called API routes.
- `.github/workflows/groundwork-mobile-release.yml` — Automated CI pipeline building Android `.aab` + `.apk` on `ubuntu-latest` and iOS `.ipa` / TestFlight on `macos-15` (manual `workflow_dispatch` or `mobile-v*` git tag).

## Local Build & Testing Commands

```bash
# 1. Build production mobile web bundle (canonical https://www.tryjalla.com) & sync Android + iOS
pnpm mobile:sync

# 2. Build an installable Android Debug APK (for direct phone testing via USB / adb / file transfer)
#    Requires JDK 21 (Gradle auto-provisions JDK 21 via Foojay if needed; pass JAVA_HOME if system default is Java 17)
pnpm mobile:android:apk
# Output: android/app/build/outputs/apk/debug/app-debug.apk

# 3. Build a Google Play Store Android App Bundle (.aab)
pnpm mobile:android:aab
# Output: android/app/build/outputs/bundle/release/app-release.aab

# 4. Open in Android Studio or Xcode (macOS required for local iOS builds)
pnpm mobile:android
pnpm mobile:ios
```

### Install Debug APK Directly on an Android Phone via USB
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## Release Signing (Google Play Store)
`android/app/build.gradle` automatically signs `release` builds when `android/keystore.properties` (gitignored) is present:

```properties
storeFile=../groundwork-upload.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=groundwork
keyPassword=YOUR_KEY_PASSWORD
```

For GitHub Actions (`.github/workflows/groundwork-mobile-release.yml`), add these repository secrets:
- **Shared:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- **Android Play Store:** `GROUNDWORK_ANDROID_KEYSTORE_BASE64`, `GROUNDWORK_ANDROID_STORE_PASSWORD`, `GROUNDWORK_ANDROID_KEY_ALIAS`, `GROUNDWORK_ANDROID_KEY_PASSWORD`
- **iOS TestFlight / App Store:** `APPLE_TEAM_ID`, `APPLE_CERT_P12_BASE64`, `APPLE_CERT_P12_PASSWORD`, `APPLE_PROVISIONING_PROFILE_BASE64`, `APPLE_PROVISIONING_PROFILE_NAME`, plus optional `ASC_API_KEY_BASE64`, `ASC_API_KEY_ID`, `ASC_API_ISSUER_ID`

## Pre-Submission Checklist (Play Store & App Store)
1. **Android App Links**: Host `public/.well-known/assetlinks.json` with your Google Play App Signing SHA-256 fingerprint for `com.tryjalla.groundwork`.
2. **iOS Universal Links**: Host `public/.well-known/apple-app-site-association` with your Apple Team ID + `com.tryjalla.groundwork`.
3. **Supabase Auth Redirect URLs**: Confirm `https://www.tryjalla.com/auth/callback` and `com.tryjalla.groundwork://auth/callback` are allowlisted in Supabase Dashboard → Authentication → URL Configuration.
4. **Push Notifications (Firebase / APNs)**: Add `android/app/google-services.json` (gitignored) when enabling FCM push notifications on Android, and enable Push Notifications capability in Xcode for iOS.
5. **Apple App Store Review Note**: Physical construction milestones & material orders are exempt from Apple IAP under Guideline 3.1.3(e). Digital SaaS subscription links (*Jalla Verify*) should follow Apple's subscription guidelines before iOS submission.
