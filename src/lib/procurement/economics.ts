// =========================================================
// Groundwork Construction Materials Marketplace — Economics Engine (Framework v1.1)
//
// Commercial rules (Single Source of Truth):
//   - 70/30 Shared Savings Model capped at 3% of supplier net material value:
//       savingsPool    = max(0, marketBenchmarkXaf - supplierNetXaf)
//       rawGwShare     = round(savingsPool * 0.30)
//       capLimit       = round(supplierNetXaf * 0.03)
//       gwRevenue      = min(rawGwShare, capLimit)
//       buyerSavings   = savingsPool - gwRevenue
//       buyerMaterials = supplierNetXaf + gwRevenue
//   - Zero-margin commodity fallback (§5.2): valid when savingsPool === 0
//     (gwRevenue = 0; pair with optional 1.5% Stage Verification add-on).
//   - Separate disclosure (§5.1): delivery fee, taxes, and optional services
//     are always broken out separately from material value.
//   - 24-hour 3-way delivery verification gate:
//       Pool 1 (Supplier proof) + Pool 2 (Groundwork verifier) required;
//       Pool 3 (Client confirm) accelerates release or auto-clears after 24h
//       if no discrepancy is flagged.
// =========================================================

export const DEFAULT_XAF_PER_USD = 610;
export const GROUNDWORK_REVENUE_CAP_PCT = 3;
export const STAGE_VERIFICATION_RATE_PCT = 1.5;
export const MAX_QUOTE_VALID_HOURS = 48;

export type PayoutSplitMode = '50_50' | '100_upfront';

export interface OfferEconomicsInput {
  supplierNetXaf: number;
  /** Supplier's own normal walk-in catalog retail price (Dec 7 local benchmark). Falls back to marketBenchmarkXaf. */
  supplierRetailXaf?: number;
  /** Loosely held regional market price shown as Tier 1 on the Buyer Offer. */
  localMarketEstimateXaf?: number;
  /** Backwards-compatible alias for supplierRetailXaf / comparable market baseline. */
  marketBenchmarkXaf: number;
  deliveryFeeXaf?: number;
  taxesXaf?: number;
  optionalServiceFeeXaf?: number;
  /** When false (Dec 9 default), applies uncapped 70/30 shared savings. Set true to optionally cap Groundwork share at capPct (3%). */
  applyCap?: boolean;
  capPct?: number;
  payoutSplitMode?: PayoutSplitMode;
  fxRateXafPerUsd?: number;
}

export interface OfferEconomicsResult {
  supplierNetXaf: number;
  supplierRetailXaf: number;
  localMarketEstimateXaf: number;
  marketBenchmarkXaf: number;
  verifiedSavingsPoolXaf: number;
  buyerSavingsShareXaf: number;
  groundworkRevenueXaf: number;
  capApplied: boolean;
  capPct: number;
  effectiveTakeRatePct: number;
  buyerSavingsPct: number;
  isSavingsOffer: boolean;
  buyerMaterialTotalXaf: number;
  deliveryFeeXaf: number;
  taxesXaf: number;
  optionalServiceFeeXaf: number;
  buyerTotalXaf: number;
  buyerTotalUsd: number;
  payoutSplitMode: PayoutSplitMode;
  supplierUpfront50Xaf: number;
  supplierFinal50Xaf: number;
}

export function calculateOfferEconomics(input: OfferEconomicsInput): OfferEconomicsResult {
  const supplierNetXaf = Math.max(0, Math.round(input.supplierNetXaf));
  const supplierRetailXaf = Math.max(
    0,
    Math.round(
      input.supplierRetailXaf && input.supplierRetailXaf > 0
        ? input.supplierRetailXaf
        : input.marketBenchmarkXaf,
    ),
  );
  const localMarketEstimateXaf = Math.max(
    0,
    Math.round(
      input.localMarketEstimateXaf && input.localMarketEstimateXaf > 0
        ? input.localMarketEstimateXaf
        : input.marketBenchmarkXaf,
    ),
  );
  const marketBenchmarkXaf = supplierRetailXaf;
  const deliveryFeeXaf = Math.max(0, Math.round(input.deliveryFeeXaf ?? 0));
  const taxesXaf = Math.max(0, Math.round(input.taxesXaf ?? 0));
  const optionalServiceFeeXaf = Math.max(0, Math.round(input.optionalServiceFeeXaf ?? 0));
  const applyCap = input.applyCap ?? false;
  const capPct = input.capPct ?? GROUNDWORK_REVENUE_CAP_PCT;
  const payoutSplitMode: PayoutSplitMode = input.payoutSplitMode ?? '50_50';
  const fx = input.fxRateXafPerUsd && input.fxRateXafPerUsd > 0 ? input.fxRateXafPerUsd : DEFAULT_XAF_PER_USD;

  const verifiedSavingsPoolXaf = Math.max(0, supplierRetailXaf - supplierNetXaf);
  const rawGwShare = Math.round(verifiedSavingsPoolXaf * 0.3);
  const capLimit = Math.round(supplierNetXaf * (capPct / 100));
  const capApplied = applyCap && rawGwShare > capLimit && verifiedSavingsPoolXaf > 0;
  const groundworkRevenueXaf = applyCap ? Math.min(rawGwShare, capLimit) : rawGwShare;
  const buyerSavingsShareXaf = Math.max(0, verifiedSavingsPoolXaf - groundworkRevenueXaf);
  const buyerMaterialTotalXaf = supplierNetXaf + groundworkRevenueXaf;
  const buyerTotalXaf = buyerMaterialTotalXaf + deliveryFeeXaf + taxesXaf + optionalServiceFeeXaf;
  const buyerTotalUsd = Math.round((buyerTotalXaf / fx) * 100) / 100;

  const effectiveTakeRatePct =
    supplierNetXaf > 0 ? Math.round((groundworkRevenueXaf / supplierNetXaf) * 10000) / 100 : 0;
  const buyerSavingsPct =
    supplierRetailXaf > 0 ? Math.round((buyerSavingsShareXaf / supplierRetailXaf) * 10000) / 100 : 0;

  const supplierTotalWithDelivery = supplierNetXaf + deliveryFeeXaf;
  const supplierUpfront50Xaf =
    payoutSplitMode === '100_upfront'
      ? supplierTotalWithDelivery
      : Math.round(supplierTotalWithDelivery * 0.5);
  const supplierFinal50Xaf =
    payoutSplitMode === '100_upfront'
      ? 0
      : Math.max(0, supplierTotalWithDelivery - supplierUpfront50Xaf);

  return {
    supplierNetXaf,
    supplierRetailXaf,
    localMarketEstimateXaf,
    marketBenchmarkXaf,
    verifiedSavingsPoolXaf,
    buyerSavingsShareXaf,
    groundworkRevenueXaf,
    capApplied,
    capPct,
    effectiveTakeRatePct,
    buyerSavingsPct,
    isSavingsOffer: verifiedSavingsPoolXaf > 0 && buyerSavingsShareXaf > 0,
    buyerMaterialTotalXaf,
    deliveryFeeXaf,
    taxesXaf,
    optionalServiceFeeXaf,
    buyerTotalXaf,
    buyerTotalUsd,
    payoutSplitMode,
    supplierUpfront50Xaf,
    supplierFinal50Xaf,
  };
}

export function calculateStageVerificationFee(buyerMaterialTotalXaf: number): number {
  return Math.max(0, Math.round(buyerMaterialTotalXaf * (STAGE_VERIFICATION_RATE_PCT / 100)));
}

export interface DeliveryGateInput {
  supplierVerifiedAt: string | null;
  gwVerifiedAt: string | null;
  gwSpecMatch: boolean | null;
  gwQtyMatch: boolean | null;
  clientConfirmedAt: string | null;
  clientDisputeReason: string | null;
  verificationDeadlineAt: string | null;
  nowMs?: number;
}

export interface DeliveryGateState {
  canReleaseFinal50: boolean;
  reason: 'disputed' | 'missing_supplier_proof' | 'missing_verifier_check' | 'verifier_flagged_mismatch' | 'awaiting_client_window' | 'client_confirmed' | 'auto_cleared_24h';
  hoursRemaining: number;
}

export function evaluateDeliveryReleaseGate(input: DeliveryGateInput): DeliveryGateState {
  const now = input.nowMs ?? Date.now();
  const deadlineMs = input.verificationDeadlineAt ? Date.parse(input.verificationDeadlineAt) : NaN;
  const hoursRemaining = Number.isFinite(deadlineMs)
    ? Math.max(0, Math.round(((deadlineMs - now) / 3_600_000) * 10) / 10)
    : 24;

  if (input.clientDisputeReason && input.clientDisputeReason.trim().length > 0) {
    return { canReleaseFinal50: false, reason: 'disputed', hoursRemaining };
  }
  if (!input.supplierVerifiedAt) {
    return { canReleaseFinal50: false, reason: 'missing_supplier_proof', hoursRemaining };
  }
  if (!input.gwVerifiedAt) {
    return { canReleaseFinal50: false, reason: 'missing_verifier_check', hoursRemaining };
  }
  if (input.gwSpecMatch === false || input.gwQtyMatch === false) {
    return { canReleaseFinal50: false, reason: 'verifier_flagged_mismatch', hoursRemaining };
  }
  if (input.clientConfirmedAt) {
    return { canReleaseFinal50: true, reason: 'client_confirmed', hoursRemaining: 0 };
  }
  if (Number.isFinite(deadlineMs) && now >= deadlineMs) {
    return { canReleaseFinal50: true, reason: 'auto_cleared_24h', hoursRemaining: 0 };
  }
  return { canReleaseFinal50: false, reason: 'awaiting_client_window', hoursRemaining };
}

export function formatXaf(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} XAF`;
}

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// =========================================================
// Cameroon Weekly Reference Price Sheet & Guided Stage Showroom
// (Indicative Douala / Yaoundé wholesale market benchmarks — v1.1 §6.1)
// =========================================================

export interface ReferenceMaterialItem {
  id: string;
  category: 'cement' | 'rebar' | 'aggregates' | 'blocks' | 'roofing' | 'plumbing';
  stageHint: string;
  nameEn: string;
  nameFr: string;
  preferredSpec: string;
  unit: string;
  defaultQty: number;
  doualaRetailBenchmarkXaf: number;
  yaoundeRetailBenchmarkXaf: number;
  marketSourceNote: string;
}

export const CAMEROON_REFERENCE_PRICES: ReferenceMaterialItem[] = [
  {
    id: 'cem-dangote-425r',
    category: 'cement',
    stageHint: 'Foundation / Structure',
    nameEn: 'Portland Cement 42.5R (50kg bag)',
    nameFr: 'Ciment Portland 42.5R (sac 50 kg)',
    preferredSpec: 'Dangote 42.5R or Cimencam Robuste 42.5',
    unit: 'bag',
    defaultQty: 100,
    doualaRetailBenchmarkXaf: 5150,
    yaoundeRetailBenchmarkXaf: 5350,
    marketSourceNote: 'Douala Bonaberi / Ndokotti retail depot benchmark',
  },
  {
    id: 'cem-cimencam-325',
    category: 'cement',
    stageHint: 'Masonry / Plastering',
    nameEn: 'Masonry Cement 32.5R (50kg bag)',
    nameFr: 'Ciment Maçonnerie 32.5R (sac 50 kg)',
    preferredSpec: 'Cimencam CPJ 35 / 32.5R',
    unit: 'bag',
    defaultQty: 80,
    doualaRetailBenchmarkXaf: 4800,
    yaoundeRetailBenchmarkXaf: 5000,
    marketSourceNote: 'Douala / Yaoundé retail hardware benchmark',
  },
  {
    id: 'reb-ha12-12m',
    category: 'rebar',
    stageHint: 'Foundation / Slab',
    nameEn: 'High-Tensile Rebar HA 12mm (12m bar)',
    nameFr: 'Fer à béton HA 12mm (barre 12 m)',
    preferredSpec: 'Prometal / Metafrique HA 12mm FeE500',
    unit: 'bar',
    defaultQty: 80,
    doualaRetailBenchmarkXaf: 6950,
    yaoundeRetailBenchmarkXaf: 7150,
    marketSourceNote: 'Douala Zone Industrielle retail steel yard benchmark',
  },
  {
    id: 'reb-ha10-12m',
    category: 'rebar',
    stageHint: 'Columns / Beams',
    nameEn: 'High-Tensile Rebar HA 10mm (12m bar)',
    nameFr: 'Fer à béton HA 10mm (barre 12 m)',
    preferredSpec: 'Prometal / Metafrique HA 10mm FeE500',
    unit: 'bar',
    defaultQty: 100,
    doualaRetailBenchmarkXaf: 4950,
    yaoundeRetailBenchmarkXaf: 5150,
    marketSourceNote: 'Douala Zone Industrielle retail steel yard benchmark',
  },
  {
    id: 'reb-ha8-12m',
    category: 'rebar',
    stageHint: 'Stirrups / Ties',
    nameEn: 'Steel Rebar HA 8mm (12m bar)',
    nameFr: 'Fer à béton HA 8mm (barre 12 m)',
    preferredSpec: 'Prometal HA 8mm',
    unit: 'bar',
    defaultQty: 120,
    doualaRetailBenchmarkXaf: 3150,
    yaoundeRetailBenchmarkXaf: 3300,
    marketSourceNote: 'Douala / Yaoundé retail steel depot benchmark',
  },
  {
    id: 'agg-sanaga-sand-20t',
    category: 'aggregates',
    stageHint: 'Foundation / Masonry',
    nameEn: 'Sanaga River Sand (20-ton truckload)',
    nameFr: 'Sable fin de la Sanaga (camion 20 t)',
    preferredSpec: 'Washed coarse Sanaga river sand, 20T tipper',
    unit: 'truck',
    defaultQty: 2,
    doualaRetailBenchmarkXaf: 165000,
    yaoundeRetailBenchmarkXaf: 185000,
    marketSourceNote: 'Douala PK14 / Yassa haulage benchmark',
  },
  {
    id: 'agg-granite-5-15',
    category: 'aggregates',
    stageHint: 'Concrete Slab / Columns',
    nameEn: 'Crushed Granite Gravel 5/15 (20-ton truck)',
    nameFr: 'Gravier concassé 5/15 (camion 20 t)',
    preferredSpec: 'Quarry-crushed 5/15 structural granite',
    unit: 'truck',
    defaultQty: 2,
    doualaRetailBenchmarkXaf: 255000,
    yaoundeRetailBenchmarkXaf: 245000,
    marketSourceNote: 'Douala / Yaoundé quarry haulage benchmark',
  },
  {
    id: 'blk-hollow-15',
    category: 'blocks',
    stageHint: 'Elevation / Walls',
    nameEn: 'Vibrated Hollow Blocks 15×20×40',
    nameFr: 'Parpaings vibrés creux 15×20×40',
    preferredSpec: 'Machine-vibrated 15cm structural hollow blocks',
    unit: 'block',
    defaultQty: 1000,
    doualaRetailBenchmarkXaf: 400,
    yaoundeRetailBenchmarkXaf: 425,
    marketSourceNote: 'Douala Logpom / Yassa blockyard benchmark',
  },
  {
    id: 'rof-alucam-045',
    category: 'roofing',
    stageHint: 'Roofing',
    nameEn: 'Alucam Pre-Painted Sheet 0.45mm (3m)',
    nameFr: 'Tôle Alucam prélaquée 0.45mm (3 m)',
    preferredSpec: 'Alucam 0.45mm Bac Alu authentic gauge',
    unit: 'sheet',
    defaultQty: 60,
    doualaRetailBenchmarkXaf: 11800,
    yaoundeRetailBenchmarkXaf: 12200,
    marketSourceNote: 'Douala authorized Alucam distributor benchmark',
  },
];

export const CAMEROON_CITIES = ['Douala', 'Yaoundé', 'Bafoussam', 'Limbe', 'Buea', 'Kribi'] as const;

export function benchmarkUnitPriceForCity(item: ReferenceMaterialItem, city: string): number {
  const normalized = city.toLowerCase();
  if (normalized.includes('yaound')) return item.yaoundeRetailBenchmarkXaf;
  return item.doualaRetailBenchmarkXaf;
}
