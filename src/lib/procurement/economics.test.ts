import { describe, expect, it } from 'vitest';
import {
  calculateOfferEconomics,
  calculateStageVerificationFee,
  evaluateDeliveryReleaseGate,
} from './economics';
import { destinationFor } from '@/lib/notification-destination';
import { estimateSupplierCatalogRetailXaf } from '@/lib/supabase/procurement';

describe('Groundwork Procurement Framework v1.1 Economics', () => {
  it('computes exact 70/30 shared savings from the v1.1 worked example', () => {
    const res = calculateOfferEconomics({
      marketBenchmarkXaf: 1_000_000,
      supplierNetXaf: 920_000,
      deliveryFeeXaf: 35_000,
      taxesXaf: 0,
      fxRateXafPerUsd: 610,
    });

    expect(res.verifiedSavingsPoolXaf).toBe(80_000);
    expect(res.groundworkRevenueXaf).toBe(24_000);
    expect(res.buyerSavingsShareXaf).toBe(56_000);
    expect(res.buyerMaterialTotalXaf).toBe(944_000);
    expect(res.capApplied).toBe(false);
    expect(res.isSavingsOffer).toBe(true);
    expect(res.buyerTotalXaf).toBe(979_000);
    expect(res.supplierUpfront50Xaf + res.supplierFinal50Xaf).toBe(955_000);
  });

  it('caps Groundwork revenue at 3% of supplier net material value and passes extra savings to buyer', () => {
    const res = calculateOfferEconomics({
      marketBenchmarkXaf: 1_200_000,
      supplierNetXaf: 1_000_000,
    });

    // Raw 30% of 200,000 = 60,000 -> capped at 3% of 1,000,000 = 30,000
    expect(res.verifiedSavingsPoolXaf).toBe(200_000);
    expect(res.capApplied).toBe(true);
    expect(res.groundworkRevenueXaf).toBe(30_000);
    expect(res.buyerSavingsShareXaf).toBe(170_000);
    expect(res.buyerMaterialTotalXaf).toBe(1_030_000);
    expect(res.effectiveTakeRatePct).toBe(3);
  });

  it('supports Dec 7 local per-supplier retail benchmarking (Philip worked example: 1.5M -> 1.0M -> 1.15M) and 100% upfront payout mode', () => {
    const res = calculateOfferEconomics({
      localMarketEstimateXaf: 1_550_000,
      supplierRetailXaf: 1_500_000,
      marketBenchmarkXaf: 1_500_000,
      supplierNetXaf: 1_000_000,
      applyCap: false,
      payoutSplitMode: '100_upfront',
    });

    expect(res.localMarketEstimateXaf).toBe(1_550_000);
    expect(res.supplierRetailXaf).toBe(1_500_000);
    expect(res.verifiedSavingsPoolXaf).toBe(500_000);
    expect(res.groundworkRevenueXaf).toBe(150_000);
    expect(res.buyerSavingsShareXaf).toBe(350_000);
    expect(res.buyerMaterialTotalXaf).toBe(1_150_000);
    expect(res.capApplied).toBe(false);
    expect(res.supplierUpfront50Xaf).toBe(1_000_000);
    expect(res.supplierFinal50Xaf).toBe(0);
  });

  it('supports v1.1 §5.2 zero-margin commodity fallback with optional 1.5% stage verification', () => {
    const res = calculateOfferEconomics({
      marketBenchmarkXaf: 950_000,
      supplierNetXaf: 950_000,
    });

    expect(res.verifiedSavingsPoolXaf).toBe(0);
    expect(res.groundworkRevenueXaf).toBe(0);
    expect(res.isSavingsOffer).toBe(false);
    expect(calculateStageVerificationFee(res.buyerMaterialTotalXaf)).toBe(14_250);
  });

  it('enforces the 24-hour 3-way delivery verification release gate', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');

    // Missing verifier check blocks payout
    expect(
      evaluateDeliveryReleaseGate({
        supplierVerifiedAt: '2026-12-07T10:00:00Z',
        gwVerifiedAt: null,
        gwSpecMatch: null,
        gwQtyMatch: null,
        clientConfirmedAt: null,
        clientDisputeReason: null,
        verificationDeadlineAt: '2026-12-08T10:00:00Z',
        nowMs: now,
      }).canReleaseFinal50,
    ).toBe(false);

    // Pool 1 + Pool 2 passed and client confirmed early -> eligible immediately
    expect(
      evaluateDeliveryReleaseGate({
        supplierVerifiedAt: '2026-12-08T08:00:00Z',
        gwVerifiedAt: '2026-12-08T09:00:00Z',
        gwSpecMatch: true,
        gwQtyMatch: true,
        clientConfirmedAt: '2026-12-08T10:00:00Z',
        clientDisputeReason: null,
        verificationDeadlineAt: '2026-12-09T08:00:00Z',
        nowMs: now,
      }),
    ).toMatchObject({ canReleaseFinal50: true, reason: 'client_confirmed' });

    // Pool 1 + Pool 2 passed and 24h elapsed with no dispute -> auto-clears
    expect(
      evaluateDeliveryReleaseGate({
        supplierVerifiedAt: '2026-12-07T08:00:00Z',
        gwVerifiedAt: '2026-12-07T11:00:00Z',
        gwSpecMatch: true,
        gwQtyMatch: true,
        clientConfirmedAt: null,
        clientDisputeReason: null,
        verificationDeadlineAt: '2026-12-08T08:00:00Z',
        nowMs: now,
      }),
    ).toMatchObject({ canReleaseFinal50: true, reason: 'auto_cleared_24h' });

    // Discrepancy raised by client freezes payout
    expect(
      evaluateDeliveryReleaseGate({
        supplierVerifiedAt: '2026-12-07T08:00:00Z',
        gwVerifiedAt: '2026-12-07T11:00:00Z',
        gwSpecMatch: true,
        gwQtyMatch: true,
        clientConfirmedAt: null,
        clientDisputeReason: '10 cement bags arrived wet',
        verificationDeadlineAt: '2026-12-08T08:00:00Z',
        nowMs: now,
      }),
    ).toMatchObject({ canReleaseFinal50: false, reason: 'disputed' });
  });

  it('auto-matches winning supplier live catalog retail prices against RFQ bid lines', () => {
    const match = estimateSupplierCatalogRetailXaf(
      {
        subtotal_net_xaf: 1_000_000,
        items: [
          {
            id: '1',
            item_name: 'Portland Cement 42.5R (50kg bag)',
            brand_name: 'Dangote',
            grade_spec: '42.5R',
            unit: 'bag',
            quantity: 100,
            unit_net_xaf: 4_800,
            line_net_xaf: 480_000,
          },
          {
            id: '2',
            item_name: 'High-Tensile Rebar HA 12mm',
            brand_name: 'Prometal',
            grade_spec: 'HA12',
            unit: 'bar',
            quantity: 80,
            unit_net_xaf: 6_500,
            line_net_xaf: 520_000,
          },
        ],
      },
      [
        {
          id: 'p1',
          supplier_id: 's1',
          name: 'Dangote Portland Cement 42.5R 50kg',
          category: 'cement',
          unit: 'bag',
          price_xaf: 5_300,
          updated_at: '2026-12-07T12:00:00Z',
        },
        {
          id: 'p2',
          supplier_id: 's1',
          name: 'Prometal Rebar HA12 12m bar',
          category: 'steel',
          unit: 'bar',
          price_xaf: 7_100,
          updated_at: '2026-12-08T09:00:00Z',
        },
      ],
    );

    expect(match.matchedLines).toBe(2);
    expect(match.totalLines).toBe(2);
    expect(match.matchedTotalXaf).toBe(100 * 5_300 + 80 * 7_100);
    expect(match.latestUpdatedAt).toBe('2026-12-08T09:00:00Z');
  });

  it('routes procurement bell notifications cleanly by actor role', () => {
    const data = { procurement_request_id: 'req-12345' };
    expect(destinationFor(data, { isAdmin: true })).toBe('/admin/procurement?request=req-12345');
    expect(destinationFor(data, { isVerifier: true })).toBe('/verifiers/deliveries');
    expect(destinationFor(data, { isContractor: true })).toBe('/work/materials/req-12345');
    expect(destinationFor(data, {})).toBe('/materials/req-12345');
  });
});
