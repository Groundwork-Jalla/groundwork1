# Groundwork Supplies & Mobile App — Product & Architecture Blueprint

> [!NOTE]
> Brainstorming & architecture plan only — no code written yet. Designed to share with Philip and Ruth so we align on scope, data model, UX, and sequencing before designing or building.

---

## Part 1: Groundwork Supplies (Supplier E-Commerce + Portal)

### 1.1 Why This Fits Groundwork (and Beats Generic E-Commerce)
Generic marketplaces (Jumia, Facebook Marketplace, WhatsApp groups) fail diaspora builders because they are disconnected from the build schedule. Groundwork has a massive unfair advantage: **every material purchase ties directly to a real project, a stage, a verified site location, and a budget.**

The three-sided value loop:
- **Diaspora Homeowner**: Eliminates material cash diversion & contractor markups — sees real Douala/Yaoundé supplier unit prices in XAF + USD, pays the verified supplier directly, and gets photo proof of delivery on site.
- **Contractor**: Stops wasting days driving between Douala & Yaoundé hardware yards; builds a material list per stage in 2 minutes and sends it to the Homeowner to approve and pay.
- **Cameroon Supplier**: Gains high-value, repeat diaspora buyers with **zero credit risk** (paid upfront before dispatch) and a clean digital storefront managed by their own staff.

```mermaid
flowchart LR
    C["Contractor on Site"] -->|"1. Builds Stage Material List (or orders directly)"| S["Groundwork Supplies"]
    H["Diaspora Homeowner"] -->|"2. Reviews Prices, Chats with Supplier, Pays Directly"| P["Verified Supplier Account"]
    P -->|"3. Confirms Receipt of Funds"| SP["Supplier Portal (Owner / Staff)"]
    SP -->|"4. Dispatches Truck + Uploads Site Delivery Photo"| SITE["Construction Site"]
    SITE -->|"5. Auto-logs Receipt & Spend"| GW["Project Stage & Costing Ledger"]
```

---

### 1.2 Architecture Decision: Same Platform vs Separate App

> [!IMPORTANT]
> **Recommendation: ONE codebase, ONE Supabase database, ONE auth system — with dedicated role portals.**

| Surface | Route / URL | Who Uses It |
|---|---|---|
| **Buyer Marketplace ("Supplies")** | `/supplies` + `/supplies/suppliers/:slug` | Homeowners & Contractors (standalone browsing + search) |
| **Project-Linked Supplies** | `/projects/:id?tab=supplies` & `/work/projects/:id?tab=supplies` | Ordering materials tied directly to a stage (e.g., Stage 5 Structure & Walls) |
| **Supplier Portal** | `/supplier/*` *(optional subdomain alias `suppliers.tryjalla.com`)* | Supplier Owners & their Staff |
| **Admin Moderation** | `/admin/suppliers` *(inside existing Admin Shell)* | Groundwork Ops & Finance staff (verify businesses, verify payout accounts, mediate disputes) |

**Why a unified backend beats building a separate standalone supplier app:**
1. **Native foreign keys to builds**: `supply_orders.project_id` and `supply_orders.stage_id` automatically sync receipts, documents, and costing — no fragile API syncing between two databases.
2. **Multi-role accounts**: A contractor who also owns a block factory, or a supplier who builds their own house, uses one login.
3. **70%+ reuse of what already exists**: `PortalShell`, Brand Green design system, EN/FR i18n, dual XAF/USD FX engine, `payout_destinations` verification, OCR receipt reader, Realtime chat architecture (Wave 3), Meta WhatsApp Cloud API v27.0 alerts (Wave 2), and Staff RBAC + Unified Audit Log.

---

### 1.3 Supplier Portal — Detailed Breakdown (`/supplier/*`)

#### A. Supplier Signup, Profile & Verification
- **Signup entry**: `/auth/signup?role=supplier` (or a dedicated *"Sell on Groundwork"* landing page `/suppliers` for Philip's outreach).
- **Onboarding profile**:
  - Business legal name, store display name, logo & storefront cover photo
  - Primary city & delivery coverage zones (e.g., Douala, Yaoundé, Kribi, Bafoussam, Buea/Limbe + inter-city delivery toggle)
  - Specialties / categories (Cement & Aggregates, Rebar & Steel, Blocks & Bricks, Roofing & Timber, Tiles & Finishing, Plumbing & Sanitary, Electrical, Paint & Hardware)
  - Business verification docs (RCCM, NIU/Taxpayer card, warehouse photo) — reviewed in `/admin/suppliers` before the store goes live with a **Verified Supplier** badge
  - Operating hours, typical dispatch lead time (e.g., *Same day in Douala · 24–48h Yaoundé*)
- **Public Supplier Storefront (`/supplies/suppliers/:slug`)**:
  - Clean shareable URL suppliers can even put in their WhatsApp bio — shows verified badge, specialties, delivery zones, response time, and full searchable catalog.

#### B. Product Catalog Management (`/supplier/catalog`)
Construction materials are NOT like clothing SKUs. The catalog should speak builder language from day one:
- **Fields per product**:
  - Name (EN/FR), photos (up to 5), brand & technical spec (e.g., *Dangote 42.5R*, *Fe500 12mm Rebar*, *15cm Hollow Block*)
  - Category + **Recommended Build Stages** (e.g., Foundation, Structure & Walls, Roofing, Finishing — powers smart recommendations inside project stages!)
  - **Construction pricing unit**: `50kg bag`, `tonne`, `m³`, `12m bar`, `piece`, `pallet`, `m²`, `20L bucket`, `10T truckload`, `20T truckload`
  - Unit price in **XAF** (automatically shown alongside `≈ USD` to diaspora buyers using Groundwork's FX engine)
  - Minimum Order Quantity (MOQ) + optional **Bulk Tier Pricing** (e.g., 1–99 bags = 5,100 XAF; 100+ bags = 4,900 XAF)
  - Stock status: `In stock`, `Low stock`, `Made to order`, `Out of stock`
  - Delivery pricing mode: Flat fee per zone, Free above X XAF, or *"Quote delivery in chat"* (essential for sand/gravel/inter-city haulage)
- **Bulk CSV / Excel upload** (Phase 2): Suppliers with 200+ hardware SKUs can upload their price list spreadsheet instead of typing items one by one.

#### C. Supplier Organization & Staff Management (`/supplier/team`)
Suppliers asked for staff to manage day-to-day operations without risking their bank accounts. Model a `supplier_accounts` organization with `supplier_members`:

| Supplier Staff Role | Catalog & Stock | Buyer Chat & Quotes | Orders & Dispatch | Payout Bank / MoMo Accounts | Invite/Remove Staff |
|---|:---:|:---:|:---:|:---:|:---:|
| **Owner** | Yes | Yes | Yes | **Yes** | **Yes** |
| **Store Manager** | Yes | Yes | Yes | Read-only | No |
| **Sales Clerk** | Read-only | Yes | View + Confirm Stock | No | No |
| **Dispatch / Driver** | No | Delivery updates only | Mark Dispatched + Upload Delivery Photo | No | No |

Every sensitive change (payout account edit, price change, order confirmation) logs to the audit trail.

#### D. Payment Details & Money Flow (Direct Today, Escrow-Ready Tomorrow)

> [!TIP]
> **Start non-custodial (direct payment + receipt verification) so you can launch fast with zero payment-licensing delays, while structuring the database so escrow/commission drops in cleanly later.**

- **Phase 1 (Launch — Direct to Verified Supplier Account)**:
  1. Supplier uploads their **Bank Account** (Afriland First Bank, Société Générale, ECOBANK, UBA, BICEC) and/or **MTN MoMo / Orange Money** merchant number in `/supplier/payouts`.
  2. Groundwork Admin verifies the account name matches the registered supplier business (reusing our existing `payout_destinations` verification pattern).
  3. Buyer places an order (or accepts a supplier quote) → sees the **verified supplier payment details** and exact order reference code (e.g., `GW-SUP-4821`).
  4. Buyer transfers directly and uploads their payment receipt right on the order (reusing Groundwork's OCR receipt reader!).
  5. Supplier confirms funds received → order moves to **Paid · Ready to Dispatch**.
  6. Supplier dispatches materials and uploads **on-site delivery photo + receiver name/confirmation** → Homeowner confirms delivery.
- **Phase 2 (Future — Team Payment Model Decision)**:
  - Keep `payment_mode ('direct' | 'escrow' | 'card')`, `subtotal`, `delivery_fee`, `platform_fee`, and `settlement_status` columns in `supply_orders` from day one.
  - When the team decides on monetization (e.g., 2–4% supplier commission, verified escrow hold released upon delivery photo, or diaspora card checkout), you switch the checkout handler without redesigning orders or catalogs.

#### E. Buyer ↔ Supplier Chat (`/supplier/messages`)
- **Two natural entry points**:
  1. **Pre-purchase inquiry** (*"Do you deliver 150 bags to Odza, Yaoundé? What's the truck fee?"*) — linked to the product/supplier.
  2. **Order thread** — automatically created when an order or contractor requisition is opened, keeping negotiations, delivery timing, and photos in one record.
- **Built-in Construction Commerce Actions inside Chat**:
  - **Send Custom Quote card**: Supplier taps *"Send quote"* inside chat (items + quantities + truck delivery fee + validity window) → Buyer clicks **Approve & Pay** right in the thread.
  - **Share Site Location / Receiver Contact**: Buyer or contractor shares the site pin and site foreman's phone number once paid.
- **WhatsApp Notification Bridge (Critical for Cameroon Reality)**:
  - Most Douala/Yaoundé suppliers live on WhatsApp, not desktop dashboards.
  - Reuse **Wave 2's Meta Cloud API v27.0** to send instant WhatsApp template pings to the supplier on: *New buyer inquiry*, *New order placed*, *Payment receipt uploaded (confirm to dispatch)*. One tap opens the exact order/chat on their phone.

---

### 1.4 How "Supplies" Appears Inside Groundwork (Homeowner & Contractor)

1. **Top-level "Supplies" nav item** (`/supplies`) in both Homeowner and Contractor sidebars:
   - Browse by **Category**, **City (Douala / Yaoundé / etc.)**, **Build Stage**, or **Verified Supplier**.
   - Clear dual pricing (`5,100 XAF · ≈ $8.50 / bag`).
2. **Inside Every Project (`Supplies` tab + Stage shortcut)**:
   - On Stage 5 (*Structure & Walls*), a subtle **"Order supplies for this stage"** action filters directly to Cement, Rebar, Blocks, Sand & Gravel for the project's city.
   - **Contractor Requisition Flow (High-Trust Differentiator)**:
     - Contractor selects materials & quantities from verified suppliers → clicks **"Send to Homeowner for payment"**.
     - Homeowner gets a clean breakdown (*exact supplier name, unit price, delivery fee, total*) → taps **Approve & Pay Supplier Directly** → zero cash passes through middlemen, and the paid receipt automatically files under the project's **Documents & Costing**.

---

### 1.5 Recommended Sequencing for Groundwork Supplies

| Phase | Deliverable | Goal |
|---|---|---|
| **Step 0 (Right Now)** | **Standalone Clickable HTML Demo** for Philip's Douala & Yaoundé meetings | Pitch suppliers next week with zero risk to live Groundwork code. Top switcher between **Buyer "Supplies" View** (Homeowner/Contractor browse, stage requisition, chat, direct pay) and **Supplier Portal View** (catalog upload, incoming orders, live buyer chat + custom quote, staff roles, payout account setup, site delivery photo). |
| **Phase 1 (MVP)** | Core Marketplace + Supplier Portal in Groundwork repo | Supplier onboarding & Admin verification, Product catalog, Public supplier storefronts, Direct-pay orders with receipt confirmation, Realtime Buyer–Supplier chat, WhatsApp alerts. |
| **Phase 2 (Depth)** | Project Integration & Supplier Operations | Contractor Material Requisition → Homeowner Pay, Supplier multi-staff RBAC, Delivery photo + receiver sign-off, Bulk CSV catalog upload, Auto-log supply receipts into Project Costing. |
| **Phase 3 (Monetization)** | Payment & Fulfillment Layer | Team-chosen payment model (card/MoMo checkout, escrow release on delivery, supplier commission, featured verified suppliers). |

---

## Part 2: Groundwork Mobile App Strategy (iOS & Android)

### 2.1 Honest Comparison of Your 3 Options

Groundwork already compiles as a **pure static React 19 + Vite + React Router v7 SPA (`ssr: false`)** outputting `build/client/index.html` and talking to Supabase + Vercel APIs. That puts you in an unusually strong position.

| Approach | Time to App Store & Play Store | Code Reuse | Native Capabilities (Push, Camera, Biometrics) | Maintenance Cost | Verdict |
|---|---|---|---|---|---|
| **1. PWA (Add to Home Screen)** | ~1 week | 100% | Limited (weak iOS push, no App Store presence) | Lowest | Good quick bridge, **not** enough for diaspora App Store trust |
| **2. Capacitor (Wrap Existing React/Vite SPA)** | **3–5 weeks** | **~95%** | **Full native** (APNs/FCM push, native camera + compression, FaceID/TouchID, Universal Links, offline queue, native share) | **1 codebase** (Web + iOS + Android stay in sync) | **Best fit for Groundwork now** |
| **3. React Native / Expo Rewrite** | 4–6+ months | ~20% (logic only; all UI rewritten) | Full native | **2x** (separate mobile team needed) | Premature — wait until 10x scale & dedicated mobile team |

> [!TIP]
> **Recommendation: Bundle the existing React/Vite app with Capacitor into ONE unified "Groundwork" app for iOS & Android.**
> Every screen you build for web (Homeowner, Contractor, Supplies, Supplier Portal, Live Chat) ships to iOS & Android automatically.

```mermaid
flowchart TD
    CODE["Single React + Vite + Tailwind Codebase"] --> WEB["Vercel Web App (tryjalla.com)"]
    CODE --> CAP["Capacitor Native Shell"]
    CAP --> IOS["iOS App Store (.ipa)"]
    CAP --> AND["Google Play Store (.aab)"]
    WEB --> API["Supabase + Vercel /api/*"]
    IOS --> API
    AND --> API
```

---

### 2.2 One App vs Separate Apps

**Ship ONE app ("Groundwork")** — not separate Homeowner, Contractor, and Supplier apps:
- After sign-in, the app renders the user's exact role experience (`Homeowner` / `Contractor` / `Supplier`), with a quick switcher if they hold multiple roles.
- **Why**: 1x App Store/Play Store listing, consolidated ratings & reviews, zero user confusion when someone sends an invite link (*"Download Groundwork"* works for everyone), and simpler Apple review.

---

### 2.3 What We Should Start Accommodating RIGHT NOW (Zero-Rewrite Guardrails)

You don't need to install Capacitor today — just adopt these **6 lightweight architectural habits** starting now so packaging iOS & Android later is plug-and-play instead of a painful refactor:

1. **Centralize API Calls Behind an `apiUrl()` Helper** *(Most Important Technical Change)*
   - Today, browser code calls `fetch('/api/events?action=...')` using a relative path.
   - Inside a Capacitor native app, the bundle runs from `capacitor://localhost` (iOS) or `https://localhost` (Android), so relative `/api/*` paths won't hit Vercel.
   - **Habit**: Route every `/api/*` call through one helper `apiUrl('/api/events?...')` that returns a relative URL on web and `${VITE_API_ORIGIN}/api/...` (e.g., `https://tryjalla.com/api/...`) when running natively — plus add CORS headers for Capacitor origins on Vercel API routes.

2. **Safe-Area & Mobile-First Layout Discipline**
   - Add `viewport-fit=cover` and CSS safe-area padding (`pb-[env(safe-area-inset-bottom)]`, `pt-[env(safe-area-inset-top)]`) to sticky headers, bottom tab bars (`PortalShell`), drawers, and the floating Live Chat launcher so iPhone Dynamic Island / notch / gesture bars never overlap tap targets.
   - Keep all interactive buttons `≥ 44px` tall and prefer bottom sheets/drawers over tiny popovers.

3. **Client-Side Navigation & Deep-Link-Ready Auth**
   - Avoid hard `window.location.href = '/...'` reloads inside app flows where React Router `navigate()` works (hard reloads feel jarring in a native WebView).
   - Keep all auth callbacks, project invite links (`/invite/:token`), and supplier order links on clean HTTPS paths so **iOS Universal Links** and **Android App Links** open straight inside the Groundwork app when installed (and fall back cleanly to the web browser when not installed).

4. **Offline-First Photo Compression & Upload Queue (Huge for Cameroon Sites)**
   - Contractors & delivery drivers in Douala/Yaoundé often shoot 6–10 MB photos on weak 3G/4G.
   - **Habit**: Compress site photos & delivery proofs client-side (e.g., max 1600px JPEG ~250 KB) before uploading to Supabase Storage, and queue failed uploads locally (IndexedDB) to auto-retry when signal returns. This benefits **both** mobile web today and the native app tomorrow!

5. **Keep Cold-Start Bundle Lean (Budget Android Phones)**
   - Keep heavy libraries (`jspdf`, `xlsx`, `pdfjs-dist`, `tesseract.js`, `leaflet`) strictly lazy-loaded per route (not imported at app root) so the Android app opens in under 2 seconds even on mid-range Tecno/Infinix/Samsung A-series devices.

6. **Plan Ahead for Apple App Store Payment Rules**
   - **Good news**: Construction milestone tracking, direct contractor payments, and **physical construction material orders (Groundwork Supplies)** are real-world goods & services — **100% exempt** from Apple's 30% In-App Purchase commission (Apple Guideline 3.1.3(e)).
   - **Watchout**: Digital SaaS subscriptions (like *Jalla Verify* monthly billing via Stripe) inside an iOS app cannot link out to Stripe checkout freely without following Apple's IAP / external-purchase rules. Planning to either offer Apple IAP for iOS subscriptions or manage plan upgrades cleanly on web avoids an App Store rejection on launch week.

---

### 2.4 Proposed Mobile Rollout Milestones (When Ready)

1. **Prep Sprint (1 week — can weave into normal web work)**: Add `apiUrl()` helper + CORS config, safe-area CSS, client-side photo compression, and lazy-load audit.
2. **Capacitor Shell Sprint (2 weeks)**: Initialize iOS + Android projects, wire Native Push Notifications (Supabase Edge/Vercel webhook → FCM & APNs for new stage updates, receipts, chat messages, and supplier orders), Native Camera/Gallery, Universal Links for invites, and Biometric lock.
3. **Beta Distribution (1 week)**: Ship to internal team + 5–10 pilot Homeowners, Contractors & Suppliers via **TestFlight (iOS)** and **Google Play Internal Testing (Android)**.
4. **Store Launch**: App Store & Play Store submission + store screenshots + privacy disclosures.


---

## Addendum — December 7, 2026 Afternoon Product Working Session Alignment (Philip, Ruth & Favour)

1. **Local Per-Supplier Retail Benchmarking:** During onboarding, each supplier enters their normal walk-in store retail prices in Groundwork Supplies and updates them as market prices move. When an RFQ is dispatched, Groundwork negotiates each supplier directly against *their own* latest retail rate (orange-to-orange) rather than forcing one global benchmark across all suppliers.
2. **Three-Tier Pricing Display on Buyer Offer:** Before payment, Homeowners and Contractors see three distinct figures:
   - **Local Market Price** (loosely held regional market reference)
   - **Supplier Retail Price** (that named Seller of Record's normal store price from their catalog)
   - **Groundwork Negotiated Price** (final buyer material price = Supplier Net Quote + Groundwork 30% share of generated savings; always lower than both Market and Retail)
3. **70/30 Shared Savings Math (Example Aligned Dec 7):** `1,500,000 XAF` Supplier Retail → `1,000,000 XAF` Negotiated Net = `500,000 XAF` Savings Pool → `350,000 XAF` (70%) Homeowner Savings + `150,000 XAF` (30%) Groundwork Revenue → **`1,150,000 XAF` Buyer Price**. *(Note: `cap_enabled` remains configurable while Finance/Philip confirm whether the v1.1 3% material cap applies or stays uncapped.)*
4. **Hard 48-Hour Max Quote Validity:** Published buyer offers expire after a maximum of 48 hours regardless of payment provider.
5. **Flexible Supplier Payout Terms:** Default `50% Upfront / 50% Post-Delivery` corporate XAF bank transfer, plus a per-supplier/per-order **`100% Upfront`** mode for Tier-1 distributors (e.g., Cogeni / Quiferou).
6. **Supplier Preferences & Partner Terms:** No automated supplier-rejection workaround (Ops may manually present an alternate bid; otherwise accept minor churn). Formal Terms of Agreement will clarify approved partner sourcing and Ops confirmation of preferred material brands during RFQ standardization.
7. **2-App Architecture Rationale:** Groundwork (`tryjalla.com`) and Groundwork Supplies (`supplies.tryjalla.com`) share one Supabase Postgres database & RLS layer while isolating supplier-only bundles (zero margin leak risk, ultra-lightweight Android UX for warehouse clerks/drivers, zero onboarding bloat on the main app, independent releases).
