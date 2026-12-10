import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/lib/i18n';
import {
  calculateStageVerificationFee,
  evaluateDeliveryReleaseGate,
  formatUsd,
  formatXaf,
} from '@/lib/procurement/economics';
import {
  approveBuyerOffer,
  confirmDeliveryByClient,
  fetchProcurementRequestDetail,
  flagDeliveryDiscrepancyByClient,
  type ProcurementRequestDetailBundle,
  type VerifierLineCheck,
} from '@/lib/supabase/procurement';
import { cn } from '@/lib/utils';
import { OrderProgressStrip } from './OrderProgressStrip';

export interface MaterialOfferDetailViewProps {
  requestId: string;
  backPath: '/materials' | '/work/materials';
}

function parseVerifierNotes(raw: string | null): { summary: string; lineChecks: VerifierLineCheck[] } {
  if (!raw) return { summary: '', lineChecks: [] };
  try {
    const parsed = JSON.parse(raw) as { summary?: string; lineChecks?: VerifierLineCheck[] };
    if (parsed && Array.isArray(parsed.lineChecks)) {
      return { summary: parsed.summary ?? '', lineChecks: parsed.lineChecks };
    }
  } catch {
    // Plain text notes from earlier deliveries
  }
  return { summary: raw, lineChecks: [] };
}

export function MaterialOfferDetailView({ requestId, backPath }: MaterialOfferDetailViewProps) {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const fr = lang === 'fr';

  const [bundle, setBundle] = useState<ProcurementRequestDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [optInStageVerification, setOptInStageVerification] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'ach' | 'wire' | 'sepa'>('wire');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clientBrandOk, setClientBrandOk] = useState(false);
  const [clientGradeOk, setClientGradeOk] = useState(false);
  const [clientQtyOk, setClientQtyOk] = useState(false);
  const [clientPhotos, setClientPhotos] = useState<File[]>([]);
  const [disputeMode, setDisputeMode] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    try {
      const data = await fetchProcurementRequestDetail(requestId);
      setBundle(data);
      if (data?.quote) {
        setOptInStageVerification(Boolean(data.quote.stage_verification_opted_in));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, [requestId]);

  const quote = bundle?.quote ?? null;
  const delivery = bundle?.delivery ?? null;

  const computedTotals = useMemo(() => {
    if (!quote) return null;
    const supplierRetail = Number(quote.supplier_retail_xaf) > 0
      ? Number(quote.supplier_retail_xaf)
      : Number(quote.market_benchmark_xaf);
    const localMarket = Number(quote.local_market_estimate_xaf) > 0
      ? Number(quote.local_market_estimate_xaf)
      : Math.max(supplierRetail, Number(quote.market_benchmark_xaf));
    const net = Number(quote.supplier_net_xaf);
    const gwRev = Number(quote.groundwork_revenue_xaf);
    const buyerMat = net + gwRev;
    const buyerSavings = Number(quote.buyer_savings_share_xaf);
    const deliveryFee = Number(quote.delivery_fee_xaf);
    const taxes = Number(quote.taxes_xaf);
    const stageFee = optInStageVerification ? calculateStageVerificationFee(buyerMat) : 0;
    const totalXaf = buyerMat + deliveryFee + taxes + stageFee;
    const fx = Number(quote.fx_rate_xaf_per_usd) || 610;
    const totalUsd = Math.round((totalXaf / fx) * 100) / 100;
    const savingsPct = supplierRetail > 0 ? Math.round((buyerSavings / supplierRetail) * 1000) / 10 : 0;
    const offerWidthPct = supplierRetail > 0 ? Math.min(100, Math.max(40, Math.round((buyerMat / supplierRetail) * 100))) : 100;
    const hoursLeft = Math.max(0, Math.round(((Date.parse(quote.expires_at) - Date.now()) / 3_600_000) * 10) / 10);
    return {
      localMarket,
      supplierRetail,
      buyerMat,
      buyerSavings,
      savingsPct,
      deliveryFee,
      taxes,
      stageFee,
      totalXaf,
      totalUsd,
      offerWidthPct,
      hoursLeft,
      isSavingsOffer: buyerSavings > 0,
    };
  }, [quote, optInStageVerification]);

  const deliveryGate = useMemo(() => {
    if (!delivery) return null;
    return evaluateDeliveryReleaseGate({
      supplierVerifiedAt: delivery.supplier_verified_at,
      gwVerifiedAt: delivery.gw_verified_at,
      gwSpecMatch: delivery.gw_spec_match,
      gwQtyMatch: delivery.gw_qty_match,
      clientConfirmedAt: delivery.client_confirmed_at,
      clientDisputeReason: delivery.client_dispute_reason,
      verificationDeadlineAt: delivery.verification_deadline_at,
    });
  }, [delivery]);

  const verifierDetail = useMemo(
    () => parseVerifierNotes(delivery?.gw_verification_notes ?? null),
    [delivery?.gw_verification_notes],
  );

  async function handleApproveOffer() {
    if (!quote || !user?.id || !acceptedTerms) return;
    setBusy(true);
    setFeedback(null);
    try {
      await approveBuyerOffer({
        quote,
        userId: user.id,
        paymentMethod,
        optInStageVerification,
      });
      setFeedback(
        fr
          ? 'Offre approuvée. Les coordonnées de virement bancaire (ACH / Virement / SEPA) seront confirmées par votre coordinateur Groundwork.'
          : 'Offer approved. Your Groundwork coordinator will share bank transfer instructions (ACH / Wire / SEPA) and confirm funding once received.',
      );
      await reload();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not approve offer.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClientConfirm() {
    if (!delivery || !bundle || !user?.id) return;
    setBusy(true);
    try {
      await confirmDeliveryByClient(delivery.id, bundle.request.id, user.id, clientPhotos);
      setClientPhotos([]);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleClientDispute() {
    if (!delivery || !bundle || !disputeReason.trim()) return;
    setBusy(true);
    try {
      await flagDeliveryDiscrepancyByClient(delivery.id, bundle.request.id, disputeReason);
      setDisputeMode(false);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="size-6 animate-spin text-brand-green" />
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-base font-semibold text-brand-near-black dark:text-white">
          {fr ? 'Demande introuvable.' : 'Material request not found.'}
        </p>
        <Link to={backPath} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-green">
          <ArrowLeft className="size-4" />
          {fr ? 'Retour aux matériaux' : 'Back to Materials'}
        </Link>
      </div>
    );
  }

  const { request, items, linkedDocument, projectName, stageName } = bundle;
  const viewerRole = backPath === '/work/materials' ? 'contractor' : 'homeowner';

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <Link
        to={backPath}
        className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-semibold text-brand-mid-grey hover:text-brand-green"
      >
        <ArrowLeft className="size-4" />
        {fr ? 'Retour aux commandes matériaux' : 'Back to Stage Materials'}
      </Link>

      {/* Unified Cross-Role Live Stepper & Next-Action Cue */}
      <div className="mt-3">
        <OrderProgressStrip status={request.status} role={viewerRole} fr={fr} />
      </div>

      {/* Request Summary Header */}
      <div className="mt-3 rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="font-mono text-xs font-bold text-brand-green dark:text-emerald-300">
              {request.request_number}
            </span>
            <h1 className="mt-1 text-xl font-bold text-brand-near-black dark:text-white">
              {projectName ?? (fr ? 'Commande matériaux' : 'Stage Materials Request')}
              {stageName ? ` · ${stageName}` : ''}
            </h1>
            <p className="mt-1 text-sm text-brand-mid-grey">
              {request.city} — {request.delivery_address}
            </p>
          </div>

          {linkedDocument && (
            <a
              href={linkedDocument.signedUrl ?? '#'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-brand-green/30 bg-brand-green/5 px-3.5 text-xs font-bold text-brand-green hover:bg-brand-green/10 dark:text-emerald-300"
            >
              <FileText className="size-4" />
              <span className="max-w-[180px] truncate">{linkedDocument.file_name}</span>
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>

        {/* Requested lines if present */}
        {items.length > 0 && !quote && (
          <div className="mt-4 border-t border-brand-border-grey pt-4 dark:border-white/10">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
              {fr ? 'Articles demandés' : 'Requested Items'}
            </p>
            <div className="mt-2 divide-y divide-brand-border-grey/60 dark:divide-white/10">
              {items.map(it => (
                <div key={it.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-semibold text-brand-near-black dark:text-white">{it.item_name}</span>
                    {it.preferred_spec && (
                      <span className="ml-2 text-xs text-brand-mid-grey">({it.preferred_spec})</span>
                    )}
                  </div>
                  <span className="font-mono text-xs font-bold text-brand-near-black dark:text-white">
                    {it.quantity} {it.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Waiting state if Ops hasn't published a Buyer Offer yet */}
      {!quote && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-800/40 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Clock className="size-5 shrink-0 text-amber-700 dark:text-amber-300" />
              <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                {fr ? 'Devis fournisseurs en cours (24–48h)' : 'Collecting Supplier Quotes (24–48h)'}
              </h2>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span className="rounded-full bg-brand-green px-2.5 py-0.5 text-white">1. {fr ? 'Reçue ✓' : 'Sent ✓'}</span>
              <span>→</span>
              <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-white">2. {fr ? 'Devis…' : 'Quoting…'}</span>
              <span>→</span>
              <span className="rounded-full bg-black/10 px-2.5 py-0.5 text-amber-900 dark:bg-white/10 dark:text-amber-200">3. {fr ? 'Offre 3 prix' : '3-Tier Offer'}</span>
            </div>
          </div>
        </div>
      )}

      {/* BUYER OFFER CARD — FRAMEWORK v1.1 COMPLIANT */}
      {quote && computedTotals && (
        <section className="mt-5 overflow-hidden rounded-2xl border border-brand-border-grey bg-white shadow-sm dark:border-white/10 dark:bg-[#1a1a1a]">
          {/* Named Seller of Record Banner (§8.2) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border-grey bg-brand-green px-5 py-4 text-white dark:border-white/10">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-white/15">
                <Building2 className="size-5 text-white" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
                  {fr ? 'Fournisseur vendeur officiel (Seller of Record)' : 'Named Seller of Record'}
                </p>
                <p className="text-base font-bold">{quote.seller_of_record_name || 'Approved Partner Supplier'}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-mono text-xs text-white/75">{quote.quote_number}</p>
              <p className="text-xs font-semibold text-emerald-200">
                {fr ? 'Facture commerciale & garantie légale fournisseur' : 'Issues commercial invoice & statutory warranty'}
              </p>
            </div>
          </div>

          <div className="space-y-6 p-5">
            {/* 3-Tier Price Comparison Strip (Dec 7 Alignment: Local Market · Supplier Retail · Groundwork Price) */}
            <div className="rounded-2xl border border-brand-border-grey bg-brand-off-white/60 p-4 dark:border-white/10 dark:bg-[#141414]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
                  {computedTotals.isSavingsOffer
                    ? fr
                      ? 'Comparatif 3 niveaux · Économie partagée 70/30'
                      : '3-Tier Price Comparison · 70/30 Shared Savings'
                    : fr
                      ? 'Tarification directe sans marge matériau (§5.2)'
                      : 'Direct Pass-Through Material Pricing (0% Material Margin)'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {quote.status === 'active' && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                      {fr ? `Validité max 48h (${computedTotals.hoursLeft}h)` : `Max 48h Lock (${computedTotals.hoursLeft}h left)`}
                    </span>
                  )}
                  {computedTotals.isSavingsOffer && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      -{computedTotals.savingsPct}% {fr ? 'vs. tarif magasin' : 'vs. supplier retail'}
                    </span>
                  )}
                </div>
              </div>

              {/* Three distinct pricing cards */}
              <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-brand-border-grey bg-white p-3 dark:border-white/10 dark:bg-[#1a1a1a]">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-brand-mid-grey">
                    {fr ? '1. Prix marché local' : '1. Local Market Price'}
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-brand-mid-grey line-through">
                    ~{formatXaf(computedTotals.localMarket)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-brand-mid-grey">
                    {fr ? 'Estimation régionale indicative' : 'Regional street market estimate'}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-800/40 dark:bg-amber-950/20">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                    {fr ? '2. Tarif magasin fournisseur' : '2. Supplier Retail Price'}
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-amber-900 line-through dark:text-amber-200">
                    {formatXaf(computedTotals.supplierRetail)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    {fr ? 'Prix catalogue normal du vendeur' : 'Seller’s normal walk-in catalog rate'}
                  </p>
                </div>

                <div className="rounded-xl border-2 border-brand-green bg-emerald-50/70 p-3 dark:border-emerald-500/60 dark:bg-emerald-950/30">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-brand-green dark:text-emerald-300">
                    {fr ? '3. Prix négocié Groundwork ✓' : '3. Groundwork Price ✓'}
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-brand-near-black dark:text-white">
                    {formatXaf(computedTotals.buyerMat)}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {computedTotals.isSavingsOffer
                      ? fr
                        ? `Vous économisez ${formatXaf(computedTotals.buyerSavings)}`
                        : `You save ${formatXaf(computedTotals.buyerSavings)}`
                      : fr
                        ? 'Prix direct négocié'
                        : 'Direct negotiated rate'}
                  </p>
                </div>
              </div>

              <div className="mt-3">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/15">
                  <div
                    className="h-full rounded-full bg-brand-green transition-all"
                    style={{ width: `${computedTotals.offerWidthPct}%` }}
                  />
                </div>
              </div>

              {/* Expandable Comparable Market & Retail Evidence */}
              <button
                type="button"
                onClick={() => setEvidenceOpen(v => !v)}
                className="mt-3 flex w-full items-center justify-between text-xs font-semibold text-brand-green hover:underline dark:text-emerald-300"
              >
                <span>
                  {fr ? 'Voir la preuve du tarif catalogue & référence marché' : 'Inspect Supplier Retail & Local Market Reference'}
                </span>
                {evidenceOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              {evidenceOpen && (
                <div className="mt-2 rounded-xl border border-brand-border-grey bg-white p-3 text-xs text-brand-mid-grey dark:border-white/10 dark:bg-[#1a1a1a]">
                  <p>{quote.market_price_evidence_notes || 'Supplier catalog retail rate benchmarked against negotiated RFQ net price.'}</p>
                  {quote.market_price_evidence_url && (
                    <a
                      href={quote.market_price_evidence_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 font-semibold text-brand-green underline"
                    >
                      {fr ? 'Ouvrir le justificatif de référence' : 'Open benchmark reference document'}
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Locked Brand & Grade Spec Lines */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
                {fr ? 'Spécifications verrouillées (Marque & Dosage)' : 'Locked Brand & Grade Specifications'}
              </h3>
              <div className="mt-2 divide-y divide-brand-border-grey/60 rounded-xl border border-brand-border-grey dark:divide-white/10 dark:border-white/10">
                {(quote.locked_items_json ?? []).map((item, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                    <div>
                      <p className="font-semibold text-brand-near-black dark:text-white">{item.item_name}</p>
                      <p className="text-xs text-brand-mid-grey">
                        {item.brand_name} · {item.grade_spec}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-brand-near-black dark:text-white">
                      {item.quantity} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Included with This Order — Compact Icon Chips (Zero Walls of Text) */}
            <div className="flex flex-wrap gap-2">
              {[
                fr ? 'Marques verrouillées' : 'Brand & grade locked',
                fr ? 'Contrôle site 24h' : '24h on-site check',
                fr ? 'Facture vendeur' : 'Seller invoice',
                fr ? 'Journal projet' : 'In Project Ledger',
              ].map((txt, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand-border-grey bg-brand-off-white/70 px-3 py-1.5 text-xs font-semibold text-brand-near-black dark:border-white/10 dark:bg-white/5 dark:text-white/85"
                >
                  <CheckCircle2 className="size-3.5 shrink-0 text-brand-green dark:text-emerald-400" />
                  {txt}
                </span>
              ))}
            </div>

            {/* Optional 1.5% Stage Verification Add-On (§3.4) */}
            {quote.status === 'active' && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-brand-border-grey bg-brand-off-white/40 px-4 py-3 dark:border-white/15 dark:bg-[#141414]">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={optInStageVerification}
                    onChange={e => setOptInStageVerification(e.target.checked)}
                    className="size-5 rounded border-brand-border-grey text-brand-green"
                  />
                  <div>
                    <p className="text-sm font-bold text-brand-near-black dark:text-white">
                      {fr ? 'Vérification d’étape (+1,5 %)' : 'Add Stage Verification (+1.5%)'}
                    </p>
                    <p className="text-xs text-brand-mid-grey">
                      {fr ? 'Optionnel · Contrôle photo après pose' : 'Optional · Post-install photo check'}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-brand-green dark:text-emerald-300">
                  +{formatXaf(calculateStageVerificationFee(computedTotals.buyerMat))}
                </span>
              </label>
            )}

            {/* Separate Cost Breakdown (§5.1) */}
            <div className="space-y-2 rounded-xl border border-brand-border-grey p-4 text-sm dark:border-white/10">
              <div className="flex justify-between">
                <span className="text-brand-mid-grey">{fr ? 'Matériaux (prix Groundwork)' : 'Materials (Groundwork Price)'}</span>
                <span className="font-mono font-semibold">{formatXaf(computedTotals.buyerMat)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-mid-grey">{fr ? 'Transport & livraison site' : 'Site Delivery & Haulage'}</span>
                <span className="font-mono font-semibold">{formatXaf(computedTotals.deliveryFee)}</span>
              </div>
              {computedTotals.taxes > 0 && (
                <div className="flex justify-between">
                  <span className="text-brand-mid-grey">{fr ? 'Taxes applicables' : 'Applicable Taxes'}</span>
                  <span className="font-mono font-semibold">{formatXaf(computedTotals.taxes)}</span>
                </div>
              )}
              {computedTotals.stageFee > 0 && (
                <div className="flex justify-between">
                  <span className="text-brand-mid-grey">{fr ? 'Vérification d’étape (1,5 % optionnel)' : 'Optional Stage Verification (1.5%)'}</span>
                  <span className="font-mono font-semibold">{formatXaf(computedTotals.stageFee)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-brand-border-grey pt-2.5 dark:border-white/10">
                <span className="font-bold text-brand-near-black dark:text-white">
                  {fr ? 'Total à régler' : 'Total Order Amount'}
                </span>
                <div className="text-right">
                  <p className="font-mono text-lg font-extrabold text-brand-green dark:text-emerald-300">
                    {formatXaf(computedTotals.totalXaf)}
                  </p>
                  <p className="font-mono text-xs text-brand-mid-grey">
                    ≈ {formatUsd(computedTotals.totalUsd)} USD
                  </p>
                </div>
              </div>
            </div>

            {/* Approve Offer / Bank Transfer Funding Notice (Payments API Deferred — Zero Cards, Zero "Escrow") */}
            {quote.status === 'active' ? (
              <div className="space-y-4 rounded-2xl border border-brand-green/25 bg-brand-green/[0.03] p-4 dark:border-emerald-500/30">
                <div className="flex items-center gap-2 text-xs font-semibold text-brand-near-black dark:text-white/85">
                  <Landmark className="size-4 shrink-0 text-brand-green dark:text-emerald-300" />
                  <span>
                    {fr ? 'Virement bancaire uniquement (ACH / Wire / SEPA · sans carte)' : 'Bank transfer only · ACH / Wire / SEPA (no cards)'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(['wire', 'ach', 'sepa'] as const).map(method => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={cn(
                        'min-h-[40px] rounded-xl border px-4 text-xs font-bold uppercase',
                        paymentMethod === method
                          ? 'border-brand-green bg-brand-green text-white'
                          : 'border-brand-border-grey bg-white text-brand-mid-grey dark:border-white/15 dark:bg-[#141414]',
                      )}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-brand-near-black dark:text-white/85">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={e => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 size-4 rounded border-brand-border-grey text-brand-green"
                  />
                  <span>
                    {fr
                      ? `J’accepte ${quote.seller_of_record_name} comme vendeur officiel (facture & marques verrouillées · offre 48h).`
                      : `I accept partner ${quote.seller_of_record_name} as Seller of Record for the locked brands above (48h offer).`}
                  </span>
                </label>

                <button
                  type="button"
                  disabled={!acceptedTerms || busy}
                  onClick={handleApproveOffer}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-green px-6 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                  {fr ? 'Valider l’offre & recevoir le RIB' : 'Approve Offer & Get Transfer Details'}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-900 dark:border-emerald-800/40 dark:bg-emerald-950/30 dark:text-emerald-200">
                <span>
                  {quote.funding_status === 'pending'
                    ? fr
                      ? 'Offre approuvée · En attente de confirmation de virement bancaire par Groundwork Ops'
                      : 'Offer Approved · Awaiting Bank Transfer Confirmation by Groundwork Ops'
                    : fr
                      ? `Financement confirmé (${quote.payment_reference ?? 'Virement'})`
                      : `Funding Confirmed (${quote.payment_reference ?? 'Bank Transfer'})`}
                </span>
                <span className="font-mono uppercase">{quote.funding_status}</span>
              </div>
            )}

            {feedback && (
              <p className="rounded-xl bg-brand-off-white px-3.5 py-2.5 text-xs font-semibold text-brand-near-black dark:bg-white/10 dark:text-white">
                {feedback}
              </p>
            )}
          </div>
        </section>
      )}

      {/* 24-HOUR 3-POOL DELIVERY VERIFICATION TRACKER */}
      {delivery && deliveryGate && (
        <section className="mt-5 rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-brand-near-black dark:text-white">
                <Truck className="size-5 text-brand-green" />
                {fr ? 'Suivi livraison & vérification 24h (3 contrôles)' : 'Delivery & 24-Hour 3-Way Verification'}
              </h2>
              <p className="mt-0.5 text-xs text-brand-mid-grey">
                {delivery.seller_invoice_number
                  ? `${fr ? 'Facture vendeur' : 'Seller Invoice'}: ${delivery.seller_invoice_number}`
                  : fr
                    ? 'En préparation au dépôt fournisseur'
                    : 'Preparing at supplier depot'}
                {delivery.driver_name ? ` · ${delivery.driver_name} (${delivery.truck_plate ?? 'Truck'})` : ''}
              </p>
            </div>
            {delivery.posted_to_project_ledger_at && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <ShieldCheck className="size-3.5" />
                {fr ? 'Inscrit au journal du projet' : 'Posted to Project Ledger'}
              </span>
            )}
          </div>

          {/* 3-Pool Progress Grid */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {/* Pool 1 */}
            <div className="rounded-xl border border-brand-border-grey p-3.5 dark:border-white/10">
              <p className="text-[11px] font-bold uppercase text-brand-mid-grey">
                {fr ? 'Contrôle 1 · Fournisseur' : 'Pool 1 · Supplier Proof'}
              </p>
              <p className="mt-1 text-sm font-bold text-brand-near-black dark:text-white">
                {delivery.supplier_verified_at
                  ? fr ? 'Livré & photographié' : 'Delivered & Uploaded'
                  : fr ? 'En attente de livraison' : 'Pending Arrival'}
              </p>
              <p className="mt-1 text-xs text-brand-mid-grey">
                {delivery.depot_loading_photos.length} {fr ? 'photos dépôt' : 'depot photos'} ·{' '}
                {delivery.supplier_proof_photos.length} {fr ? 'photos site' : 'site photos'}
              </p>
            </div>

            {/* Pool 2 */}
            <div className="rounded-xl border border-brand-border-grey p-3.5 dark:border-white/10">
              <p className="text-[11px] font-bold uppercase text-brand-mid-grey">
                {fr ? 'Contrôle 2 · Vérificateur Groundwork' : 'Pool 2 · Groundwork Verifier'}
              </p>
              <p className="mt-1 text-sm font-bold text-brand-near-black dark:text-white">
                {delivery.gw_verified_at
                  ? delivery.gw_spec_match && delivery.gw_qty_match
                    ? fr ? 'Marque & quantités conformes' : 'Spec & Count Verified'
                    : fr ? 'Écart signalé sur site' : 'Mismatch Flagged'
                  : fr ? 'Inspection en cours' : 'Awaiting Site Check'}
              </p>
              {verifierDetail.lineChecks.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-brand-mid-grey">
                  {verifierDetail.lineChecks.map((lc, i) => (
                    <li key={i} className="flex justify-between">
                      <span className="truncate">{lc.item_name}</span>
                      <span className={lc.delivered_qty >= lc.ordered_qty && lc.brand_ok && lc.grade_ok !== false ? 'font-mono text-emerald-700' : 'font-mono text-rose-600'}>
                        {lc.delivered_qty}/{lc.ordered_qty} {lc.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Pool 3 */}
            <div className="rounded-xl border border-brand-border-grey p-3.5 dark:border-white/10">
              <p className="text-[11px] font-bold uppercase text-brand-mid-grey">
                {fr ? 'Contrôle 3 · Client / Entrepreneur (24h)' : 'Pool 3 · Homeowner / Contractor Check'}
              </p>
              <p className="mt-1 text-sm font-bold text-brand-near-black dark:text-white">
                {delivery.client_confirmed_at
                  ? fr ? 'Marque, grade & qté confirmés' : 'Brand, Grade & Count Confirmed'
                  : delivery.client_dispute_reason
                    ? fr ? 'Écart signalé (paiement gelé)' : 'Discrepancy Held'
                    : deliveryGate.hoursRemaining > 0
                      ? `${deliveryGate.hoursRemaining}h ${fr ? 'restantes' : 'remaining'}`
                      : fr ? 'Fenêtre 24h écoulée' : '24h Window Cleared'}
              </p>
              {delivery.client_dispute_reason && (
                <p className="mt-1 text-xs text-rose-600">{delivery.client_dispute_reason}</p>
              )}
            </div>
          </div>

          {/* Client / Contractor 3-Point On-Site Check during 24h Window */}
          {delivery.supplier_verified_at && !delivery.client_confirmed_at && !delivery.client_dispute_reason && (
            <div className="mt-4 space-y-3 border-t border-brand-border-grey pt-4 dark:border-white/10">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
                  {fr ? 'Vérification Client / Entrepreneur (3 points)' : 'Homeowner / Contractor On-Site Check (3 Points)'}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {([
                    [clientBrandOk, setClientBrandOk, fr ? '1. Marque conforme' : '1. Brand Match'],
                    [clientGradeOk, setClientGradeOk, fr ? '2. Grade conforme' : '2. Grade Match'],
                    [clientQtyOk, setClientQtyOk, fr ? '3. Quantité exacte' : '3. Count Match'],
                  ] as const).map(([checked, setter, label], idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setter(v => !v)}
                      className={cn(
                        'flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors',
                        checked
                          ? 'border-brand-green bg-brand-green text-white'
                          : 'border-brand-border-grey bg-brand-off-white/50 text-brand-near-black dark:border-white/15 dark:bg-[#141414] dark:text-white',
                      )}
                    >
                      <CheckCircle2 className="size-4" />
                      {label}
                    </button>
                  ))}
                </div>
                <label className="mt-2.5 flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-brand-green/50 bg-brand-green/[0.03] px-3 text-xs font-bold text-brand-green hover:bg-brand-green/10 dark:text-emerald-300">
                  <Camera className="size-4" />
                  <span>
                    {clientPhotos.length > 0
                      ? `${clientPhotos.length} ${fr ? 'photo(s) de réception prête(s)' : 'on-site receipt photo(s) ready'}`
                      : fr
                        ? 'Ajouter une photo chantier (optionnel)'
                        : 'Attach On-Site Receipt Photo (Optional)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    className="hidden"
                    onChange={e => setClientPhotos(Array.from(e.target.files ?? []))}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  disabled={busy || !(clientBrandOk && clientGradeOk && clientQtyOk)}
                  onClick={handleClientConfirm}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-green px-5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-45"
                >
                  <CheckCircle2 className="size-4" />
                  {fr ? 'Confirmer la bonne réception' : 'Confirm Delivery Received'}
                </button>

                {!disputeMode ? (
                  <button
                    type="button"
                    onClick={() => setDisputeMode(true)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-300 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                  >
                    <AlertTriangle className="size-4" />
                    {fr ? 'Signaler un écart / problème' : 'Flag Brand, Grade or Count Issue'}
                  </button>
                ) : (
                  <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={disputeReason}
                      onChange={e => setDisputeReason(e.target.value)}
                      placeholder={fr ? 'Décrivez l’écart constaté...' : 'Describe wrong brand, grade, or shortage...'}
                      className="min-h-[44px] flex-1 rounded-xl border border-rose-300 px-3 text-base dark:bg-[#141414]"
                    />
                    <button
                      type="button"
                      disabled={busy || !disputeReason.trim()}
                      onClick={handleClientDispute}
                      className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {fr ? 'Geler le solde' : 'Hold Settlement'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
