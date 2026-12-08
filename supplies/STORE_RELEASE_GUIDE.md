# Groundwork Supplies — Google Play Store & Apple App Store Release Guide

**App Name:** Groundwork Supplies  
**Bundle ID (iOS) / Application ID (Android):** `com.tryjalla.supplies`  
**Version:** `1.0.0` (`versionCode: 1`)  
**Primary Domain:** `https://supplies.tryjalla.com`  
**Backend:** Shared Supabase project with `tryjalla.com`

---

## 1. What Is Already Configured & Store-Compliant
- **Native Capacitor Projects:** `supplies/android/` and `supplies/ios/` generated with all 6 plugins (`@capacitor/app`, `@capacitor/camera`, `@capacitor/keyboard`, `@capacitor/push-notifications`, `@capacitor/splash-screen`, `@capacitor/status-bar`).
- **Branded Store & Native Assets:**
  - `supplies/store-assets/app-store-icon-1024.png` (1024×1024 RGB, zero transparency — Apple-compliant)
  - `supplies/store-assets/play-store-icon-512.png` (512×512 hi-res icon)
  - `supplies/store-assets/play-store-feature-graphic-1024x500.png` (1024×500 Play Store banner)
  - Adaptive Android launcher icons (`mipmap-*`, `#122D2B` background) + portrait/landscape splash screens
  - iOS `AppIcon.appiconset` + `Splash.imageset`
- **Mandatory Store Compliance Included:**
  - **In-App Account Deletion (`/privacy`):** Satisfies Apple App Store Guideline 5.1.1(v) and Google Play Data Safety account deletion rules.
  - **iOS Privacy Manifest (`ios/App/App/PrivacyInfo.xcprivacy`):** Declares `NSPrivacyTracking = false`, `UserDefaults (CA92.1)`, and collected account/photo data types.
  - **iOS `Info.plist`:** Camera & Photo Library usage descriptions, `ITSAppUsesNonExemptEncryption = false`, and custom URL scheme `com.tryjalla.supplies`.
  - **Android `AndroidManifest.xml`:** `CAMERA` (`required="false"`), `POST_NOTIFICATIONS`, `allowBackup="false"`, App Links (`https://supplies.tryjalla.com`), and `FileProvider`.
  - **Android Release Signing Hook:** `android/app/build.gradle` reads `android/keystore.properties` cleanly without storing secrets in git.

---

## 2. Google Play Store Submission (Android `.aab`)

### Step A — Generate Your Upload Keystore (One-Time)
```bash
cd supplies/android
keytool -genkey -v -keystore supplies-upload.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias groundwork-supplies
cp keystore.properties.example keystore.properties
# Edit keystore.properties with your real passwords (never commit it!)
```

### Step B — Build Signed Production App Bundle (`.aab`)
```bash
cd supplies
pnpm mobile:build
npx cap sync android
cd android
./gradlew bundleRelease
```
Upload `supplies/android/app/build/outputs/bundle/release/app-release.aab` in **Google Play Console → Testing / Production → Create new release**.

### Step C — Enable Android App Links
1. In **Play Console → Setup → App Signing**, copy the **SHA-256 certificate fingerprint**.
2. Paste it into `supplies/public/.well-known/assetlinks.json` and redeploy `supplies/` on Vercel.

### Step D — Play Console Data Safety Answers
- **Data collected:** Name, Email address, Phone number, Photos/documents (user-uploaded receipts, KYB docs, site delivery proof).
- **Data shared with third parties:** None sold or used for advertising (`Tracking: No`).
- **Encrypted in transit:** Yes (HTTPS/TLS).
- **Account deletion URL:** `https://supplies.tryjalla.com/privacy`.

---

## 3. Apple App Store Submission (iOS)

### Step A — Configure Signing & Associated Domains in Xcode (macOS)
```bash
cd supplies
pnpm mobile:build
npx cap sync ios
npx cap open ios
```
In Xcode → **App Target → Signing & Capabilities**:
1. Select your **Apple Developer Team** and confirm Bundle Identifier = `com.tryjalla.supplies`.
2. Add capability **Associated Domains** → `applinks:supplies.tryjalla.com`.
3. Add `PrivacyInfo.xcprivacy` to the `App` target membership if not auto-linked.
4. Update `YOUR_APPLE_TEAM_ID` in `supplies/public/.well-known/apple-app-site-association` and redeploy Vercel.

### Step B — Archive & Upload to App Store Connect
1. Select **Any iOS Device (arm64)** → **Product → Archive**.
2. Click **Distribute App → App Store Connect → Upload**.
3. Wait for build processing in App Store Connect, test via **TestFlight**, then submit for App Review.

### Step C — App Store Review Notes (Copy-Paste to Avoid IAP Rejection)
> **App Store Review Guideline 3.1.3(e) — Physical Goods & Services Outside the App:**  
> Groundwork Supplies is a B2B/B2C construction materials marketplace for physical building supplies (cement, steel rebar, gravel, roofing, tiles) delivered by truck to physical construction sites in Cameroon. Payments for physical construction materials are made directly between the buyer and the KYB-verified supplier via bank transfer or Mobile Money (non-custodial, 0% markup). No digital goods or unlockable digital content are sold in this app.
>
> **Demo Account for Reviewers:** Provide a test buyer/supplier email & password in App Store Connect Review Information.

---

## 4. Ready-to-Use Store Listing Copy (EN & FR)

### English
- **App Name:** Groundwork Supplies
- **Subtitle (30 chars):** Verified Building Materials
- **Short Description (80 chars):** Order cement, rebar & finishes directly from KYB-verified depots in Cameroon.
- **Full Description:**  
  Groundwork Supplies connects Homeowners, Diaspora Builders, and Contractors directly with KYB-verified construction material suppliers across Cameroon — with live XAF & USD pricing and 0% buyer markup.  
  • Browse KYB-verified depots in Douala, Yaoundé, Kribi & beyond  
  • Compare transparent cement, rebar, aggregates, roofing & finishing prices  
  • Contractors build 0%-markup material requests for Homeowners to pay directly  
  • Upload transfer receipts and track truck plate & live delivery ETA  
  • Capture truck-gate offload photos, signed waybills, and report discrepancies instantly  
  • Suppliers manage incoming orders, Excel/CSV catalogues, verified payout accounts & team roles in one app

### Français
- **Nom :** Groundwork Supplies
- **Sous-titre :** Matériaux de construction vérifiés
- **Description courte :** Commandez ciment, fer et finitions directement auprès de dépôts vérifiés KYB au Cameroun.


---

## 5. Cloud Mobile Builds via GitHub Actions (No Mac Required!)

Workflow file: `.github/workflows/supplies-mobile-release.yml`

Trigger from **GitHub → Actions → Groundwork Supplies — Mobile Release → Run workflow** (or by pushing a git tag like `git tag supplies-v1.0.0 && git push origin supplies-v1.0.0`).

### Required GitHub Repository Secrets
Add these under **GitHub → Settings → Secrets and variables → Actions**:

| Platform | Secret Name | How to Generate |
| :--- | :--- | :--- |
| **Shared** | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Same values as `.env` |
| **Android** | `SUPPLIES_ANDROID_KEYSTORE_BASE64` | `base64 -w 0 supplies/android/supplies-upload.jks` |
| **Android** | `SUPPLIES_ANDROID_STORE_PASSWORD` | Your keystore password |
| **Android** | `SUPPLIES_ANDROID_KEY_ALIAS` | `groundwork-supplies` |
| **Android** | `SUPPLIES_ANDROID_KEY_PASSWORD` | Your key password |
| **iOS** | `APPLE_TEAM_ID` | 10-char Team ID from Apple Developer Portal |
| **iOS** | `APPLE_CERT_P12_BASE64` | Base64 of Apple Distribution `.p12` certificate |
| **iOS** | `APPLE_CERT_P12_PASSWORD` | Password used when exporting `.p12` |
| **iOS** | `APPLE_PROVISIONING_PROFILE_BASE64` | Base64 of App Store `.mobileprovision` for `com.tryjalla.supplies` |
| **iOS** | `APPLE_PROVISIONING_PROFILE_NAME` | Exact profile name from Apple Developer Portal |
| **iOS (Auto TestFlight)** | `ASC_API_KEY_BASE64`, `ASC_API_KEY_ID`, `ASC_API_ISSUER_ID` | App Store Connect → Users & Access → Integrations → App Store Connect API |

*(Even before adding signing secrets, the workflow still runs full TypeScript, Vitest, unsigned Android `.aab`, and unsigned iOS Xcode Release verification builds on every manual trigger!)*

---

## 6. Store Screenshots Ready to Upload
- **Apple App Store (6.7" iPhone — `1290×2796` RGB PNG):** `supplies/store-assets/ios-6.7/01-marketplace.png` … `05-site-delivery-signoff.png`
- **Google Play Store (`1080×1920` RGB PNG):** `supplies/store-assets/android-1080x1920/01-marketplace.png` … `05-site-delivery-signoff.png`
