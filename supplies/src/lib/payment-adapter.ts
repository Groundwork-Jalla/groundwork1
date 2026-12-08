/**
 * Groundwork Construction Materials Marketplace (Framework v1.1) —
 * Shared-Savings Economics Engine & Pluggable Funding/Settlement Adapter.
 *
 * Rules enforced:
 *  1. 70/30 Shared Savings (§3.1): Buyer retains 70% of verified savings; Groundwork
 *     retains 30%, CAPPED at 3% of material value (excl. delivery & taxes).
 *  2. Supplier receives 100% of accepted net project quote (zero sales commission).
 *  3. Zero-margin strategic commodity fallback (§5.2): valid at 0% Groundwork share
 *     without falsely labeling the order as a savings offer.
 *  4. Approved commercial wording (§8.1): never uses prohibited words ("escrow",
 *     "guaranteed quality", "lowest price", "insured").
 *  5. ACH / Wire / SEPA only when payment rails activate (zero cards in MVP).
 */

export type BuyerPaymentMethod = 'ach' | 'wire' | 'sepa';
export type CollectionRail = 'stripe_ach_wire' | 'bridge_virtual_account' | 'manual_wire';
export type DisbursementRail = 'manual_xaf_bank' | 'yellow_card' | 'circle_cpn';
export type PayoutSplitMode = '50_50' | '100_upfront';

export const ALLOWED_BUYER_PAYMENT_METHODS: readonly BuyerPaymentMethod[] = ['ach', 'wire', 'sepa'] as const;
export const DEFAULT_QUOTE_VALID_HOURS = 48;
export const MAX_QUOTE_VALID_HOURS = 48;
export const VERIFICATION_WINDOW_HOURS = 24;
export const DEFAULT_FX_XAF_PER_USD = 610;
export const GROUNDWORK_SAVINGS_SHARE_RATIO = 0.30;
export const GROUNDWORK_MATERIAL_CAP_RATIO = 0.03;

export interface QuoteEconomics {
  supplierNetXaf: number;
  marketBenchmarkXaf: number;
  verifiedSavingsPoolXaf: number;
  buyerSavingsXaf: number;
  buyerSavingsPct: number;
  groundworkMarginXaf: number;
  groundworkMarginPct: number;
  capLimitXaf: number;
  capApplied: boolean;
  deliveryFeeXaf: number;
  taxesXaf: number;
  optionalServiceFeeXaf: number;
  buyerTotalXaf: number;
  buyerTotalUsd: number;
  upfront50Xaf: number;
  final50Xaf: number;
  isSavingsOffer: boolean;
  valid: boolean;
  validationError: string | null;
}

/**
 * Deterministic Framework v1.1 §3.1–§3.3 Shared-Savings Calculator.
 * Supports optional manual `buyerTotalXaf` override ONLY if it stays within
 * `supplierNet <= buyerMaterial <= marketBenchmark` and within the 3% cap.
 */
export function computeQuoteEconomics(params: {
  supplierNetXaf: number;
  marketBenchmarkXaf: number;
  buyerTotalXaf?: number;
  deliveryFeeXaf?: number;
  taxesXaf?: number;
  optionalServiceFeeXaf?: number;
  fxRateXafPerUsd?: number;
}): QuoteEconomics {
  const net = Math.max(0, Math.round(params.supplierNetXaf));
  const market = Math.max(0, Math.round(params.marketBenchmarkXaf));
  const delivery = Math.max(0, Math.round(params.deliveryFeeXaf ?? 0));
  const taxes = Math.max(0, Math.round(params.taxesXaf ?? 0));
  const optionalFee = Math.max(0, Math.round(params.optionalServiceFeeXaf ?? 0));
  const fx = params.fxRateXafPerUsd && params.fxRateXafPerUsd > 0 ? params.fxRateXafPerUsd : DEFAULT_FX_XAF_PER_USD;

  const savingsPool = Math.max(0, market - net);
  const rawGwShare = Math.round(savingsPool * GROUNDWORK_SAVINGS_SHARE_RATIO);
  const capLimit = Math.round(net * GROUNDWORK_MATERIAL_CAP_RATIO);
  const autoGwRevenue = Math.min(rawGwShare, capLimit);

  // If caller passed a custom buyerTotalXaf (e.g. Ops form input), validate it against v1.1 guardrails
  const hasExplicitBuyer = typeof params.buyerTotalXaf === 'number' && params.buyerTotalXaf > 0;
  const buyerMaterial = hasExplicitBuyer
    ? Math.round(params.buyerTotalXaf!) - delivery - taxes - optionalFee
    : net + autoGwRevenue;

  const gwRevenue = Math.max(0, buyerMaterial - net);
  const capApplied = hasExplicitBuyer ? gwRevenue >= capLimit && rawGwShare > capLimit : rawGwShare > capLimit;
  const buyerSavings = Math.max(0, market - buyerMaterial);
  const buyerSavingsPct = market > 0 ? Math.round((buyerSavings / market) * 1000) / 10 : 0;
  const gwTakePct = net > 0 ? Math.round((gwRevenue / net) * 1000) / 10 : 0;
  const buyerAllIn = buyerMaterial + delivery + taxes + optionalFee;
  const buyerTotalUsd = Math.round((buyerAllIn / fx) * 100) / 100;
  const upfront50Xaf = Math.floor(net / 2);
  const final50Xaf = net - upfront50Xaf;

  let validationError: string | null = null;
  if (net <= 0) {
    validationError = 'Supplier accepted net quote must be greater than 0 XAF.';
  } else if (market <= 0) {
    validationError = 'Verified comparable market price is required.';
  } else if (buyerMaterial < net) {
    validationError = 'Buyer material price cannot be below the supplier accepted net quote.';
  } else if (buyerMaterial > market) {
    validationError = 'Buyer material price cannot exceed the verified comparable market price (§5.1).';
  } else if (gwRevenue > capLimit) {
    validationError = `Groundwork revenue (${gwRevenue.toLocaleString()} XAF) exceeds the 3% pilot material cap (${capLimit.toLocaleString()} XAF).`;
  }

  return {
    supplierNetXaf: net,
    marketBenchmarkXaf: market,
    verifiedSavingsPoolXaf: savingsPool,
    buyerSavingsXaf: buyerSavings,
    buyerSavingsPct,
    groundworkMarginXaf: gwRevenue,
    groundworkMarginPct: gwTakePct,
    capLimitXaf: capLimit,
    capApplied,
    deliveryFeeXaf: delivery,
    taxesXaf: taxes,
    optionalServiceFeeXaf: optionalFee,
    buyerTotalXaf: buyerAllIn,
    buyerTotalUsd,
    upfront50Xaf,
    final50Xaf,
    isSavingsOffer: buyerSavings > 0,
    valid: validationError === null,
    validationError,
  };
}

export function isQuoteExpired(expiresAtIso: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!expiresAtIso) return false;
  const ts = Date.parse(expiresAtIso);
  if (!Number.isFinite(ts)) return false;
  return nowMs >= ts;
}

export function formatCountdown(targetIso: string | null | undefined, nowMs: number = Date.now()): {
  expired: boolean;
  label: string;
  hoursRemaining: number;
} {
  if (!targetIso) return { expired: false, label: '—', hoursRemaining: 0 };
  const diffMs = Date.parse(targetIso) - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return { expired: true, label: 'Expired', hoursRemaining: 0 };
  }
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return {
    expired: false,
    label: `${hours}h ${String(mins).padStart(2, '0')}m`,
    hoursRemaining: hours,
  };
}

export interface DeliveryVerificationSnapshot {
  supplier_verified_at: string | null;
  gw_verified_at: string | null;
  gw_spec_match: boolean | null;
  gw_qty_match: boolean | null;
  client_confirmed_at: string | null;
  client_dispute_reason: string | null;
  verification_deadline_at: string | null;
}

export interface FinalPayoutGateResult {
  eligible: boolean;
  reason: string;
  pool1SupplierDone: boolean;
  pool2GroundworkDone: boolean;
  pool3ClientConfirmed: boolean;
  window24hElapsed: boolean;
  hasDispute: boolean;
}

export function evaluateFinalPayoutEligibility(
  delivery: DeliveryVerificationSnapshot | null | undefined,
  nowMs: number = Date.now(),
): FinalPayoutGateResult {
  if (!delivery) {
    return {
      eligible: false,
      reason: 'Awaiting dispatch and documented delivery evidence.',
      pool1SupplierDone: false,
      pool2GroundworkDone: false,
      pool3ClientConfirmed: false,
      window24hElapsed: false,
      hasDispute: false,
    };
  }

  const pool1SupplierDone = Boolean(delivery.supplier_verified_at);
  const pool2GroundworkDone = Boolean(
    delivery.gw_verified_at && delivery.gw_spec_match === true && delivery.gw_qty_match === true,
  );
  const pool3ClientConfirmed = Boolean(delivery.client_confirmed_at);
  const hasDispute = Boolean(delivery.client_dispute_reason?.trim());
  const window24hElapsed = isQuoteExpired(delivery.verification_deadline_at, nowMs);

  if (hasDispute) {
    return {
      eligible: false,
      reason: 'Hold: Client flagged a delivery discrepancy. Resolve before releasing final 50%.',
      pool1SupplierDone,
      pool2GroundworkDone,
      pool3ClientConfirmed,
      window24hElapsed,
      hasDispute,
    };
  }

  if (!pool1SupplierDone) {
    return {
      eligible: false,
      reason: 'Waiting on Pool 1: Supplier on-site delivery evidence.',
      pool1SupplierDone,
      pool2GroundworkDone,
      pool3ClientConfirmed,
      window24hElapsed,
      hasDispute,
    };
  }

  if (!pool2GroundworkDone) {
    return {
      eligible: false,
      reason: 'Waiting on Pool 2: Groundwork on-site brand, grade & quantity check.',
      pool1SupplierDone,
      pool2GroundworkDone,
      pool3ClientConfirmed,
      window24hElapsed,
      hasDispute,
    };
  }

  if (pool3ClientConfirmed) {
    return {
      eligible: true,
      reason: 'All 3 verification pools aligned — Final 50% ready for corporate bank settlement.',
      pool1SupplierDone,
      pool2GroundworkDone,
      pool3ClientConfirmed,
      window24hElapsed,
      hasDispute,
    };
  }

  if (window24hElapsed) {
    return {
      eligible: true,
      reason: 'Supplier + Groundwork aligned and 24h client window elapsed cleanly — Final 50% ready to settle.',
      pool1SupplierDone,
      pool2GroundworkDone,
      pool3ClientConfirmed,
      window24hElapsed,
      hasDispute,
    };
  }

  return {
    eligible: false,
    reason: 'Supplier + Groundwork aligned. Waiting for optional Client confirmation or 24h window completion.',
    pool1SupplierDone,
    pool2GroundworkDone,
    pool3ClientConfirmed,
    window24hElapsed,
    hasDispute,
  };
}

export interface BankTransferInstructions {
  rail: CollectionRail;
  railLabel: string;
  accountName: string;
  bankName: string;
  routingOrBicLabel: string;
  routingOrBicValue: string;
  accountOrIbanLabel: string;
  accountOrIbanValue: string;
  memoReference: string;
  settlementEta: string;
  notice: string;
}

/**
 * Returns Approved Project Funding & Payment-Release transfer instructions (v1.1 §8.1 compliant).
 */
export function getBuyerPaymentInstructions(
  method: BuyerPaymentMethod,
  quoteNumber: string,
  railOverride?: CollectionRail,
): BankTransferInstructions {
  const configuredRail =
    railOverride
    || ((import.meta.env?.VITE_PROCUREMENT_RAIL as CollectionRail | undefined) ?? 'stripe_ach_wire');

  const railLabel =
    configuredRail === 'bridge_virtual_account'
      ? 'Bridge by Stripe · Approved Project Funding Account'
      : 'Groundwork Approved Project Funding Flow · Dedicated ACH/Wire Account';

  if (method === 'sepa') {
    return {
      rail: configuredRail,
      railLabel,
      accountName: 'Jalla Groundwork Client Project Funding',
      bankName: configuredRail === 'bridge_virtual_account' ? 'Bridge EUR Virtual IBAN (SEPA)' : 'Dedicated EUR Project Funding Account',
      routingOrBicLabel: 'BIC / SWIFT',
      routingOrBicValue: 'JALLAEURXXX',
      accountOrIbanLabel: 'Dedicated IBAN',
      accountOrIbanValue: 'DE89 3704 0044 0532 0130 00',
      memoReference: quoteNumber,
      settlementEta: '1–2 business days (SEPA Transfer)',
      notice: 'Credit and debit cards are not accepted on high-value material orders during the pilot. Include your offer reference in the transfer memo.',
    };
  }

  if (method === 'wire') {
    return {
      rail: configuredRail,
      railLabel,
      accountName: 'Jalla Groundwork Client Project Funding',
      bankName: configuredRail === 'bridge_virtual_account' ? 'Lead Bank / Bridge USD Virtual Account' : 'Dedicated USD Project Funding Account',
      routingOrBicLabel: 'Fedwire Routing / SWIFT',
      routingOrBicValue: '021000021 / CHASUS33',
      accountOrIbanLabel: 'Account Number',
      accountOrIbanValue: '8840-9214-7701',
      memoReference: quoteNumber,
      settlementEta: 'Same-day to 1 business day (Bank Wire)',
      notice: 'Supplier proceeds are recorded separately from Groundwork revenue under the approved payment-release workflow.',
    };
  }

  return {
    rail: configuredRail,
    railLabel,
    accountName: 'Jalla Groundwork Client Project Funding',
    bankName: configuredRail === 'bridge_virtual_account' ? 'Lead Bank / Bridge USD Virtual Account' : 'Dedicated USD ACH Funding Account',
    routingOrBicLabel: 'ACH Routing Number',
    routingOrBicValue: '021000021',
    accountOrIbanLabel: 'Account Number',
    accountOrIbanValue: '8840-9214-7701',
    memoReference: quoteNumber,
    settlementEta: '1–3 business days (US ACH Bank Transfer)',
    notice: 'Include your offer reference in the transfer memo. Funding is confirmed before the supplier is instructed to fulfill.',
  };
}
