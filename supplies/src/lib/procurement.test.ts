import { describe, expect, it } from 'vitest';
import {
  ALLOWED_BUYER_PAYMENT_METHODS,
  computeQuoteEconomics,
  evaluateFinalPayoutEligibility,
  formatCountdown,
  getBuyerPaymentInstructions,
  isQuoteExpired,
} from '@/lib/payment-adapter';
import { shouldRevealSupplierToBuyer } from '@/lib/procurement';

describe('Groundwork Framework v1.1 shared-savings economics & risk gates', () => {
  it('matches the v1.1 §3.3 illustrative 70/30 transaction to the exact franc', () => {
    const ok = computeQuoteEconomics({
      supplierNetXaf: 920_000,
      marketBenchmarkXaf: 1_000_000,
      fxRateXafPerUsd: 610,
    });
    expect(ok.valid).toBe(true);
    expect(ok.verifiedSavingsPoolXaf).toBe(80_000);
    expect(ok.buyerSavingsXaf).toBe(56_000);
    expect(ok.buyerSavingsPct).toBe(5.6);
    expect(ok.groundworkMarginXaf).toBe(24_000);
    expect(ok.capApplied).toBe(false);
    expect(ok.buyerTotalXaf).toBe(944_000);
    expect(ok.upfront50Xaf).toBe(460_000);
    expect(ok.final50Xaf).toBe(460_000);
    expect(ok.isSavingsOffer).toBe(true);
  });

  it('enforces the 3% material-value cap when verified savings pool is large', () => {
    const capped = computeQuoteEconomics({
      supplierNetXaf: 800_000,
      marketBenchmarkXaf: 1_000_000,
    });
    expect(capped.valid).toBe(true);
    // 30% of 200,000 = 60,000, capped at 3% of 800,000 = 24,000
    expect(capped.groundworkMarginXaf).toBe(24_000);
    expect(capped.capApplied).toBe(true);
    expect(capped.buyerSavingsXaf).toBe(176_000);
    expect(capped.buyerTotalXaf).toBe(824_000);

    // Rejects manual override exceeding 3% cap
    const overCap = computeQuoteEconomics({
      supplierNetXaf: 800_000,
      marketBenchmarkXaf: 1_000_000,
      buyerTotalXaf: 860_000,
    });
    expect(overCap.valid).toBe(false);

    // Supports zero-margin strategic commodity fallback (§5.2) without claiming savings
    const commodity = computeQuoteEconomics({
      supplierNetXaf: 1_000_000,
      marketBenchmarkXaf: 1_000_000,
    });
    expect(commodity.valid).toBe(true);
    expect(commodity.groundworkMarginXaf).toBe(0);
    expect(commodity.isSavingsOffer).toBe(false);
  });

  it('allows ACH, Wire, and SEPA only (zero cards) and uses v1.1 approved wording (no "escrow")', () => {
    expect(ALLOWED_BUYER_PAYMENT_METHODS).toEqual(['ach', 'wire', 'sepa']);
    expect((ALLOWED_BUYER_PAYMENT_METHODS as readonly string[]).includes('card')).toBe(false);

    for (const m of ALLOWED_BUYER_PAYMENT_METHODS) {
      const instr = getBuyerPaymentInstructions(m, 'GWQ-20261207-ABC12', 'stripe_ach_wire');
      expect(`${instr.railLabel} ${instr.notice}`.toLowerCase()).not.toContain('escrow');
    }

    const planA = getBuyerPaymentInstructions('sepa', 'GWQ-20261207-ABC12', 'bridge_virtual_account');
    expect(planA.rail).toBe('bridge_virtual_account');
    expect(planA.railLabel).toContain('Bridge by Stripe');
  });

  it('enforces the 24-hour 3-way delivery verification gate for final 50% settlement', () => {
    const arrivedAt = Date.parse('2026-12-07T10:00:00Z');
    const deadlineIso = new Date(arrivedAt + 24 * 3600 * 1000).toISOString();

    expect(
      evaluateFinalPayoutEligibility(
        {
          supplier_verified_at: '2026-12-07T10:05:00Z',
          gw_verified_at: null,
          gw_spec_match: null,
          gw_qty_match: null,
          client_confirmed_at: null,
          client_dispute_reason: null,
          verification_deadline_at: deadlineIso,
        },
        arrivedAt + 2 * 3600 * 1000,
      ).eligible,
    ).toBe(false);

    expect(
      evaluateFinalPayoutEligibility(
        {
          supplier_verified_at: '2026-12-07T10:05:00Z',
          gw_verified_at: '2026-12-07T14:00:00Z',
          gw_spec_match: true,
          gw_qty_match: true,
          client_confirmed_at: null,
          client_dispute_reason: null,
          verification_deadline_at: deadlineIso,
        },
        arrivedAt + 25 * 3600 * 1000,
      ).eligible,
    ).toBe(true);
  });

  it('names the supplier transparently as Seller of Record right on the offer (§5.3, §8.2)', () => {
    expect(shouldRevealSupplierToBuyer('quote_ready')).toBe(true);
    expect(shouldRevealSupplierToBuyer('paid_100')).toBe(true);

    const now = Date.parse('2026-12-07T12:00:00Z');
    expect(isQuoteExpired('2026-12-09T12:00:00Z', now)).toBe(false);
    expect(formatCountdown('2026-12-09T12:00:00Z', now).label).toBe('48h 00m');
  });
});
