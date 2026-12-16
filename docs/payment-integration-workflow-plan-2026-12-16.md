# Groundwork by Jalla — Payment Integration Technical Workflow Plan

**Prepared by:** Favour Nwachukwu (Founding Systems & Product Lead)  
**Prepared for:** Philip N. Tete (Founder / CEO) — Weekend Review ahead of Monday OKR Call  
**Date:** December 16, 2026  
**Status:** Technical Draft for Executive Sign-Off  
**Scope:** Groundwork Core (`tryjalla.com`) & Groundwork Supplies (`supplies.tryjalla.com`)

---

## 1. Executive Summary & Design Principles

Groundwork operates **two distinct construction payment flows** that share one database, one audit trail, and one pluggable payment rail architecture:

1. **Project Stage Payments (Groundwork Core):** Diaspora or local homeowners funding verified construction stages executed by contractors.
2. **Managed Material Procurement (Groundwork Supplies):** Homeowners funding verified building-material offers fulfilled by vetted Cameroonian suppliers under Framework v1.1 (70/30 shared savings capped at 3% of material value, 0% supplier sales commission).

### Non-Negotiable Architecture & Compliance Guardrails
- **Bank Rails Only on High-Value Transfers (No Cards in Pilot):** Collection uses **US ACH, Bank Wire, and EUR SEPA** only — eliminating 2.9%+ card fees and chargeback exposure on multi-thousand-dollar construction transfers.
- **Approved Commercial Terminology (Framework v1.1 §8.1):** All UI, emails, receipts, and API contracts strictly use *Approved Project Funding*, *Payment-Release Workflow*, *Verified Delivery Evidence*, and *Direct Corporate Bank Settlement*. Prohibited terms are enforced out of the codebase by automated tests.
- **Segregated Accounting:** Supplier net proceeds are tracked separately from Groundwork service revenue at the database ledger level from day one.
- **Zero-Disruption Phased Rollout:** Pilot operations launch immediately using dedicated corporate bank instructions + AI receipt verification + manual XAF bank settlement, while automated collection (**Bridge by Stripe**) and automated XAF disbursement (**Swychr / Yellow Card**) plug into the exact same state machine without rewriting frontend flows.

---

## 2. Current Production Baseline (Already Built in Repo)

| Layer | Current Codebase Implementation | Live Status |
| :--- | :--- | :--- |
| **Core Project Stage Payments** | Ordered stage progression, dual-origin workflows, double-confirmed receipt decisions, partial/replacement receipts, immutable ledger (`20261114000000_project_payment_review.sql`). | **Live** |
| **AI Receipt Verification** | Anthropic Claude Vision + `pdfjs-dist` (`api/_handlers/read-payment-receipt.ts`) with strict JSON schema extraction, live multi-currency FX conversion, SHA-256 duplicate detection, and fail-closed checks. | **Live** (non-expiring API key rotated Dec 14) |
| **Stripe Subscriptions** | Webhook handler with `stripe_event_id` idempotency (`api/stripe/webhook.ts`) & Customer Portal (`api/stripe/portal.ts`). | **Live** |
| **Swychr Payout Scaffolding** | Token client (`api/swychr/_client.ts`), runtime `app_config` settings (`_config.ts`), signed webhook (`_webhook.ts`), and 5-min Vercel Cron status poller (`api/swychr-poll`). | **Scaffolded** (awaiting live credentials & policy sign-off) |
| **Supplies Economics & 3-Way Gate** | Deterministic 70/30 shared-savings calculator with 3% cap (`computeQuoteEconomics`), 48h offer expiry, and 3-pool delivery verification gate (`evaluateFinalPayoutEligibility`) in `supplies/src/lib/payment-adapter.ts`. | **Live** (using placeholder bank details until confirmed) |

---

## 3. Target Pluggable Rail Architecture

Every funding and settlement step goes through a **two-sided adapter** so providers can be swapped per corridor without touching UI screens or approval workflows:

```text
DIASPORA / BUYER FUNDING (CollectionRail)
  ├── Phase 1 (Pilot):  manual_wire  (Dedicated Jalla USD/EUR Bank Account + AI Receipt Check)
  ├── Phase 2 (Target): bridge_virtual_account  (Bridge by Stripe — USD ACH/Wire & EUR SEPA Virtual IBANs)
  └── Phase 2 (Alt):    stripe_ach_wire  (Stripe Financial Connections / Wire)
                │
                ▼
     [ Groundwork Payment Ledger (Supabase PostgreSQL + RLS + Idempotent Webhook Log) ]
       • Matches exact transfer amount & reference code (GW-PRJ-XXXX / GW-SUP-XXXX)
       • Separates Supplier/Contractor Principal vs. Groundwork Revenue
       • Enforces 3-Pool Delivery Gate (Supplies) or Stage Evidence Approval Gate (Core)
                │
                ▼
LOCAL CAMEROON SETTLEMENT (DisbursementRail)
  ├── Phase 1 (Pilot):  manual_xaf_bank  (Corporate XAF transfer to verified Supplier/Contractor RIB)
  ├── Phase 2 (Auto):   swychr  (Already scaffolded in api/swychr/ — XAF Bank & Mobile Money)
  └── Phase 2 (Alt):    yellow_card / circle_cpn  (Stablecoin-to-XAF corporate liquidity rail)
```

---

## 4. End-to-End Technical Workflows

### 4.1 Flow A — Groundwork Supplies (Managed Material Procurement)

1. **RFQ & Net Quote Lock (`48-hour validity`):**
   - Groundwork Ops issues a structured RFQ from a verified project BOQ.
   - Approved supplier submits their **Net Quote in XAF** (0% supplier commission).
   - Ops verifies comparable market benchmark → `computeQuoteEconomics()` locks:
     - Supplier Net Payout (100% of accepted net quote)
     - Buyer Material Savings (70% of savings pool)
     - Groundwork Service Share (30% of savings pool, strictly capped at **3% of material value**)
     - Buyer All-In Total (XAF + locked USD/EUR equivalent)
2. **Buyer Acceptance & Funding Instruction Generation:**
   - Buyer accepts the offer and selects payment method: **US ACH**, **Bank Wire**, or **EUR SEPA**.
   - **Phase 1:** Displays Jalla's dedicated USD/EUR funding account + unique memo code (`GW-SUP-XXXX`). Buyer uploads bank confirmation → Claude Vision extracts amount/currency/reference + SHA-256 duplicate check → Ops confirms bank credit.
   - **Phase 2 (Bridge Virtual Account):** System provisions (or reuses) a dedicated Bridge Virtual Account (`USD ACH/Wire` or `EUR SEPA IBAN`) tied to the buyer/order. When funds land, Bridge fires a signed webhook → `api/events?action=bridge-webhook` verifies signature, checks idempotency key, matches exact amount, logs `payment_webhook_events`, and transitions order automatically to `funded_ready_to_fulfill`.
3. **Upfront Supplier Settlement (`50/50` or `100% Upfront`):**
   - Order funding confirmation unlocks upfront payout preparation (`50%` standard, or `100%` for pre-approved strategic commodities like bulk cement).
   - Payout target is locked strictly to the supplier's **Admin-verified Corporate Bank RIB** (from KYB onboarding; never ad-hoc personal accounts).
   - **Dual-Control Gate:** Ops prepares settlement batch → Founder/Finance approves transfers above threshold → transfer executes (`manual_xaf_bank` with bank slip upload in Phase 1; automated `swychr` / `yellow_card` API call in Phase 2).
   - Supplier receives instant in-app + WhatsApp dispatch authorization.
4. **3-Pool Delivery Verification & Final 50% Release:**
   - **Pool 1 (Supplier):** Driver uploads yard-loading + site-offload photos/video and delivery note.
   - **Pool 2 (Groundwork Field Verifier):** Confirms brand, grade, and exact quantity on-site (`gw_spec_match = true` & `gw_qty_match = true`).
   - **Pool 3 (Buyer / Client):** Confirms delivery in-app **OR** 24-hour verification window elapses cleanly with zero discrepancy flag.
   - `evaluateFinalPayoutEligibility()` unlocks **Final 50% XAF settlement** to Supplier RIB, records Groundwork's capped revenue entry, and auto-files the paid procurement receipt into the project's **Costing & Documents** tab.

### 4.2 Flow B — Groundwork Core (Project Stage Payments)

- **Current Live Workflow (Preserved):** Direct Homeowner → Contractor payment with AI receipt verification, contractor acknowledgment, partial payment tracking, and ordered stage unlocking.
- **Optional Managed Stage Rail (Phase 2/3):** For diaspora homeowners who prefer funded stage releases through Groundwork rather than sending direct wires to a contractor:
  1. Homeowner funds stage budget into their project's **Bridge Virtual Account** (USD/EUR).
  2. Contractor completes stage and submits site photos/evidence; Groundwork Field Verifier signs off.
  3. Homeowner approves stage evidence → triggers **Contractor Payout Release** via Swychr / local XAF corporate bank transfer to the contractor's verified payout destination.
  4. `api/swychr-poll` (5-min cron) + webhook records final settlement hash and automatically unlocks the next build stage.

### 4.3 Edge Cases, Reconciliation & Security Controls

| Scenario | Technical System Behavior |
| :--- | :--- |
| **Webhook Replay / Network Retry** | Every inbound webhook and outbound payout carries a unique deterministic idempotency key (`provider + event_id` / `order_id + tranche`). Duplicate events return `200 OK` as a safe no-op; zero duplicate credits or payouts. |
| **Underpayment (Short Transfer)** | Order remains in `funding_partial`; system records received amount, computes exact shortfall, and notifies buyer to top up before supplier fulfillment starts. |
| **Overpayment / FX Drift** | Surplus above locked offer total is logged to `unallocated_credit_xaf` for Ops review (apply to next stage/order or refund to originating bank account only — never third-party accounts). |
| **Delivery Discrepancy Flagged** | Setting `client_dispute_reason` immediately locks `evaluateFinalPayoutEligibility()` (`eligible = false`), freezing Final 50% settlement until Admin Ops logs resolution. |
| **Bank Detail Tampering** | Changing a Supplier RIB or Contractor payout account immediately resets verification status to `pending_review` and blocks payouts until re-verified by Admin Ops (logged in immutable audit trail). |
| **Webhook Security & Secrets** | Cryptographic signature verification (HMAC-SHA256 / Ed25519) over raw request bytes (`api/_lib/body.ts`); fail-closed rejection if provider keys or webhook secrets are missing or expired. |

---

## 5. Provider Comparison & Rail Selection

### 5.1 Collection Rails (Diaspora USD / EUR Inbound)

| Rail | Supported Methods | Pros | Constraints | Recommended Phase |
| :--- | :--- | :--- | :--- | :--- |
| **Dedicated Corporate Bank (`manual_wire`)** | US ACH, Wire, EUR SEPA | Zero integration delay; works on Day 1 for pilot orders. | Manual bank statement check + AI receipt matching. | **Phase 1 (Now)** |
| **Bridge by Stripe (`bridge_virtual_account`)** | Dedicated USD ACH/Wire & EUR SEPA Virtual IBANs | Auto-reconciliation via webhook; native USD/EUR → USDC treasury for fast Africa liquidity; Stripe-backed compliance. | Requires Bridge KYB approval for Jalla Technologies Inc. (US entity + DUNS `14-946-6139`). | **Phase 2 (Primary Automated)** |
| **Stripe ACH / Bank Transfers (`stripe_ach_wire`)** | US ACH Direct Debit / Wire | Already have live Stripe account & webhook handler. | Higher US-only friction for EUR SEPA; slower settlement (3–5 days ACH); no native XAF off-ramp. | **Phase 2 (Backup)** |

### 5.2 Disbursement Rails (Cameroon XAF Outbound)

| Rail | Supported Destinations | Pros | Constraints | Recommended Phase |
| :--- | :--- | :--- | :--- | :--- |
| **Manual Corporate Bank (`manual_xaf_bank`)** | All Cameroon banks (Afriland, SG, UBA, Ecobank, BICEC) | 100% coverage for large B2B supplier invoices (1M–20M+ XAF); zero API risk in pilot. | Manual execution + slip upload by Finance/Ops. | **Phase 1 (Now)** |
| **Swychr (`swychr`)** | Cameroon Bank & MTN/Orange MoMo | **Client, webhook, and 5-min poller already built in `api/swychr/`**; fast to turn on once credentials & float are funded. | Verify per-transaction caps for high-value supplier orders & live FX spread. | **Phase 2 (Contractors / Mid-Ticket)** |
| **Yellow Card / Circle CPN** | B2B USDC → XAF Corporate Bank Settlement | Built specifically for high-value USD/USDC → CEMAC/XAF B2B liquidity with tighter spreads than retail wires. | Requires corporate KYB onboarding + compliance review. | **Phase 3 (High-Ticket Supplies)** |

---

## 6. Additive Database & API Implementation Plan

Zero breaking changes to existing tables. All additions are additive, idempotent migrations under PostgreSQL RLS:

### 6.1 Additive Database Tables
1. `virtual_funding_accounts`: Maps `user_id` / `project_id` → `provider` (`bridge` | `stripe`), `currency` (`USD` | `EUR`), `external_account_id`, masked routing/IBAN display fields, `status`.
2. `payment_webhook_events`: Append-only idempotency log (`provider`, `external_event_id` UNIQUE, `event_type`, `payload_sha256`, `processed_at`, `status`).
3. `payment_transfers`: Unified ledger for every inbound collection and outbound disbursement (`direction`, `entity_type` [`project_stage` | `supplier_order`], `entity_id`, `tranche` [`upfront_50` | `final_50` | `full_100` | `stage`], `rail`, `amount_minor`, `currency`, `fx_rate_locked`, `principal_xaf`, `groundwork_revenue_xaf`, `status`, `approved_by`, `provider_reference`).

### 6.2 API Actions (Routed via `api/events.ts`)
- `bridge-virtual-account-create`: Authenticated buyer/ops endpoint to provision a dedicated USD/EUR funding account.
- `bridge-webhook`: Raw-body signature-verified inbound funding webhook → auto-reconciles order/stage funding & sends EN/FR confirmation email + WhatsApp alert.
- `admin-disbursement-prepare` & `admin-disbursement-approve`: Enforces 2-person approval above configured XAF threshold, verifies 3-pool gate (Supplies) or stage approval (Core), and triggers the configured `DisbursementRail`.
- `disbursement-poll` (5-min Vercel Cron alongside existing `swychr-poll`): Reconciles pending outbound transfers to terminal `settled` / `failed` state.

---

## 7. Phased Rollout Schedule

| Phase | Target Window | Engineering Deliverables | Business Outcome |
| :--- | :--- | :--- | :--- |
| **Phase 1 — Pilot Hardening** | **Week 1 (Immediate)** | Replace placeholder bank details in `payment-adapter.ts` with real Jalla corporate funding details (via `app_config`/env); add Admin Finance reconciliation queue & dual-approval log for manual XAF RIB payouts. | Run first 5–10 live Supplies & Core orders immediately with full auditability. |
| **Phase 2 — Automated Collection (Bridge)** | **Weeks 2–4** | Apply additive DB migration; build Bridge Virtual Account provisioning + signed `bridge-webhook` auto-reconciliation; automated underpayment/overpayment alerts; end-to-end sandbox + live smoke tests. | Buyers fund via dedicated USD/EUR accounts with zero manual receipt chasing. |
| **Phase 3 — Automated XAF Disbursement** | **Weeks 5–7** | Activate live Swychr credentials (already wired in `api/swychr/`) and/or integrate Yellow Card API; connect 3-pool delivery gate → dual-approval payout execution → automated ledger & accounting export. | Sub-24h supplier & contractor XAF settlements with full end-to-end automation. |

---

## 8. Decisions Needed from Philip (Monday OKR Sign-Off)

Please confirm the 6 items below so engineering can start Phase 1 & Phase 2 immediately after Monday's OKR call:

| # | Decision Needed | Recommended Default | Philip's Sign-Off |
| :--- | :--- | :--- | :--- |
| **1** | **Live Jalla Corporate Funding Bank Details (Phase 1):** Confirm real USD (ACH/Wire) and EUR (SEPA) account details to replace placeholders in `payment-adapter.ts`. | Store in Supabase `app_config` (Admin-editable, never hardcoded in client bundle). | `[ ] Confirmed` |
| **2** | **Primary Automated Collection Rail:** Confirm **Bridge by Stripe** as Phase 2 collection rail & share Bridge KYB/sandbox onboarding status. | **Bridge by Stripe** (USD ACH/Wire + EUR SEPA Virtual IBANs). | `[ ] Bridge` / `[ ] Stripe` |
| **3** | **Primary Cameroon XAF Disbursement Rail:** Confirm whether to activate **Swychr** first (already scaffolded), onboard **Yellow Card**, or stay on manual corporate XAF bank transfers for the first 10 pilot orders. | Manual corporate XAF bank for first 10 orders, then **Swychr / Yellow Card**. | `[ ] Manual → Swychr` / `[ ] Yellow Card` |
| **4** | **Dual-Approval Payout Threshold:** Above what amount must a second Admin (Founder/Finance) co-approve a disbursement before funds move? | **1,500,000 XAF (~$2,500 USD)** — Ops prepares, Founder approves. | `[ ] 1.5M XAF` / `[ ] Other: ___` |
| **5** | **FX Rate Lock & Buffer Policy:** Confirm FX pricing rule during the 48-hour quote validity window. | Live mid-market FX + **1.5% buffer**, locked for 48 hours; auto-reprice if expired. | `[ ] Confirmed` |
| **6** | **Rollout Priority:** Enable automated payment rails on **Groundwork Supplies first** or **Project Stage Payments** simultaneously? | **Groundwork Supplies first** (direct revenue driver), then optional Managed Stage Payments. | `[ ] Supplies First` / `[ ] Both` |
