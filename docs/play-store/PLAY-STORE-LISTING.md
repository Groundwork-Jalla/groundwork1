# Groundwork by Jalla — Google Play Console Submission Guide (`com.tryjalla.groundwork`)

**Package Name:** `com.tryjalla.groundwork`  
**Version:** `1.0.0` (`versionCode: 1`, Target SDK 36, Min SDK 24)  
**Signed AAB Output:** `android/app/build/outputs/bundle/release/app-release.aab`  
**Privacy Policy URL:** `https://www.tryjalla.com/privacy`  
**Support Email:** `support@tryjalla.com`  
**Website:** `https://www.tryjalla.com`

---

## 1. Default Store Listing (English — `en-US`)

- **App Name (30 chars max):**  
  `Groundwork by Jalla`

- **Short Description (80 chars max — 74 chars):**  
  `Manage construction builds remotely with stage tracking & verified proof.`

- **Full Description (v1.1 Legal-Safe — Zero prohibited terms):**
```text
Groundwork by Jalla helps homeowners, diaspora builders, contractors, and field verifiers organize and track residential and commercial construction projects with clear visibility from foundation to handover — in English and Français.

WHAT YOU CAN DO WITH GROUNDWORK:
• Structured Project Stages & Budgets: Break any build into clear, ordered construction stages with multi-currency budget tracking (XAF, USD, EUR, GBP, CAD) and Bill of Quantities (BOQ) organization.
• Verified Stage Evidence & On-Site Photos: Contractors upload dated site progress photos and stage deliverables; independent field verifiers document on-site inspections before clients review and approve each milestone.
• Transparent Payment Receipt Tracking: Homeowners upload bank transfer or payment receipts with automated receipt-reading validation, multi-currency conversion, and clear contractor receipt confirmation — keeping every stage balance documented in one shared ledger.
• Direct Project Messaging & Alerts: Keep homeowners, contractors, and Groundwork project coordinators aligned inside dedicated project threads with real-time push notifications.
• Managed Material Procurement Integration: Coordinate verified material requests and track project-linked deliveries cleanly alongside your construction budget.
• Bilingual Experience: Switch seamlessly between English and Français at any time.

Are you a building material supplier in Cameroon? Download Groundwork Supplies or visit https://supplies.tryjalla.com.
```

- **Category:** `Business` (or `House & Home` — `Business` matches Groundwork Supplies cleanly)
- **Tags:** `Construction`, `Project management`, `Business`

---

## 2. Production Release Notes (`v1.0.0`)

```xml
<en-US>
Initial release of Groundwork by Jalla for homeowners, contractors, and field verifiers: structured construction stage tracking, multi-currency budgets, on-site photo evidence & approvals, AI-assisted payment receipt tracking, direct project messaging, and full English/Français support.
</en-US>
```

---

## 3. Google Play Console Declarations Checklist

| Section | Exact Answer |
| :--- | :--- |
| **App Access** | *All or some functionality is restricted* → Provide dedicated Google Play review credentials (e.g. a clean demo homeowner/contractor account created specifically for Play review; never use admin credentials!). |
| **Ads** | *No, my app does not contain ads.* |
| **Content Rating (IARC)** | All *No* (no violence, gambling, user-generated public social feed; B2B/project workspace messaging only) → **Everyone / PEGI 3**. |
| **Target Audience** | **18 and over**. |
| **News / COVID-19 / Health Apps** | *No* (not a news app, not a health app). |
| **Government Apps** | *No*. |
| **Financial Features** | *My app doesn't provide any financial features* (Groundwork tracks uploaded transfer receipts and project budgets; it does not process card payments, lend money, or hold deposits inside the Android app). |
| **Advertising ID** | *No* (no ad SDKs). |
| **Data Safety** | Collects: **Name, Email address, Phone number, Photos/Videos & Files (user-uploaded site photos & receipts), In-app messages, App diagnostics/crash logs**. Encrypted in transit (HTTPS/TLS). Account & data deletion available via `https://www.tryjalla.com/privacy` and account settings. Data NOT sold or shared with third-party advertisers. |
| **AI Asset Declaration** | Select **Don't label assets** (unless any promotional graphic used generative AI, in which case label only that asset). |

---

## 4. Visual Assets Included in `docs/play-store/`
- `app-icon-512x512.png` (512 × 512 px, PNG)
- `feature-graphic-1024x500.png` (1024 × 500 px, PNG)
- **Phone Screenshots (1080 × 1920 px, 9:16):**
  1. `phone-01-home-en.png` — Groundwork Landing (English)
  2. `phone-02-home-fr.png` — Groundwork Landing (Français)
  3. `phone-03-signin.png` — Secure Sign-In Screen
  4. `phone-04-dashboard.png` — Homeowner Build Dashboard (`Alex Mbah`)
  5. `phone-05-project-stages.png` — Live Project Overview, Budget (`$73,770` · `40% complete`) & Stages View
