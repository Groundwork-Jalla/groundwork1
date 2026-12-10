import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/lib/i18n';
import {
  benchmarkUnitPriceForCity,
  calculateOfferEconomics,
  CAMEROON_REFERENCE_PRICES,
  evaluateDeliveryReleaseGate,
  formatUsd,
  formatXaf,
  type PayoutSplitMode,
} from '@/lib/procurement/economics';
import {
  addStandardizedRequestItem,
  confirmManualFundingAndCreateSettlementPlan,
  dispatchRfqsToSuppliers,
  estimateSupplierCatalogRetailXaf,
  fetchAdminProcurementWorkspace,
  markSupplierPayoutPaid,
  publishBuyerOffer,
  recordOffPlatformSupplierBid,
  updateSupplierKybFromAdmin,
  type AdminProcurementRecord,
  type ApprovedSupplierWithMetrics,
  type CatalogRetailMatchResult,
  type PilotKpiSnapshot,
  type ProcurementBidRow,
} from '@/lib/supabase/procurement';
import { getSignedDocumentUrl } from '@/lib/supabase/documents';
import { OrderProgressStrip } from '@/components/procurement/OrderProgressStrip';
import { cn } from '@/lib/utils';

export default function AdminProcurementPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const fr = lang === 'fr';
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<'queue' | 'suppliers'>('queue');
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<AdminProcurementRecord[]>([]);
  const [suppliers, setSuppliers] = useState<ApprovedSupplierWithMetrics[]>([]);
  const [allSuppliers, setAllSuppliers] = useState<ApprovedSupplierWithMetrics[]>([]);
  const [kpis, setKpis] = useState<PilotKpiSnapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string>(() => searchParams.get('request') ?? '');
  const [signedBoqUrl, setSignedBoqUrl] = useState<string | null>(null);
  const [refSheetOpen, setRefSheetOpen] = useState(false);
  const [catalogMatchInfo, setCatalogMatchInfo] = useState<CatalogRetailMatchResult | null>(null);

  // Standardizer quick-add form
  const [newItemName, setNewItemName] = useState('');
  const [newItemSpec, setNewItemSpec] = useState('');
  const [newItemUnit, setNewItemUnit] = useState('bag');
  const [newItemQty, setNewItemQty] = useState('100');
  const [newItemUnitBench, setNewItemUnitBench] = useState('5150');

  // RFQ Dispatch
  const [selectedSupplierIds, setSelectedSupplierIds] = useState<string[]>([]);
  const [rfqNotes, setRfqNotes] = useState('');

  // Off-Platform / Unpartnered Supplier Quote Entry (Dec 9 alignment: informal quarries & unpartnered distributors)
  const [showOffPlatform, setShowOffPlatform] = useState(false);
  const [offSupplierName, setOffSupplierName] = useState('');
  const [offSupplierPhone, setOffSupplierPhone] = useState('');
  const [offBrand, setOffBrand] = useState('');
  const [offGrade, setOffGrade] = useState('');
  const [offNetXaf, setOffNetXaf] = useState('');
  const [offDeliveryXaf, setOffDeliveryXaf] = useState('0');

  // Buyer Offer Builder (3-Tier Pricing + Uncapped 70/30 + Payout Split Mode)
  const [selectedBidId, setSelectedBidId] = useState<string>('');
  const [localMarketEstimateXaf, setLocalMarketEstimateXaf] = useState<string>('');
  const [supplierRetailXaf, setSupplierRetailXaf] = useState<string>('');
  const [applyCap, setApplyCap] = useState<boolean>(false);
  const [payoutSplitMode, setPayoutSplitMode] = useState<PayoutSplitMode>('50_50');
  const [marketEvidenceNotes, setMarketEvidenceNotes] = useState<string>(
    'Supplier catalog retail price benchmarked against negotiated RFQ quote',
  );
  const [marketEvidenceUrl, setMarketEvidenceUrl] = useState<string>('');
  const [taxesXaf, setTaxesXaf] = useState<string>('0');

  // Deferred Funding & Payout References
  const [fundingRef, setFundingRef] = useState('');
  const [payoutRef, setPayoutRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function selectBidForOffer(bid: ProcurementBidRow, supplierList: ApprovedSupplierWithMetrics[]) {
    setSelectedBidId(bid.id);
    const sup = supplierList.find(s => s.id === bid.supplier_id);
    const match = estimateSupplierCatalogRetailXaf(bid, sup?.catalogItems ?? []);
    setCatalogMatchInfo(match);
    const retailBaseline =
      match.matchedTotalXaf > 0
        ? match.matchedTotalXaf
        : Math.round(Number(bid.subtotal_net_xaf) * 1.15);
    const localEstimate = Math.round(retailBaseline * 1.04);
    setSupplierRetailXaf(String(retailBaseline));
    setLocalMarketEstimateXaf(String(localEstimate));
    setPayoutSplitMode(sup?.default_payout_split ?? '50_50');
    if (match.matchedLines > 0 && sup) {
      const updatedStr = match.latestUpdatedAt
        ? new Date(match.latestUpdatedAt).toLocaleDateString()
        : 'recent';
      setMarketEvidenceNotes(
        `${sup.business_name} store catalog retail benchmark (${match.matchedLines}/${match.totalLines} lines matched · updated ${updatedStr})`,
      );
    }
  }

  async function reload() {
    setLoading(true);
    try {
      const ws = await fetchAdminProcurementWorkspace();
      setRecords(ws.records);
      setSuppliers(ws.suppliers);
      setAllSuppliers(ws.allSuppliers);
      setKpis(ws.kpis);
      const deepLinked = searchParams.get('request');
      if (deepLinked && ws.records.some(r => r.request.id === deepLinked)) {
        setSelectedId(deepLinked);
      } else if (!selectedId && ws.records[0]) {
        setSelectedId(ws.records[0].request.id);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const active = useMemo(
    () => records.find(r => r.request.id === selectedId) ?? records[0] ?? null,
    [records, selectedId],
  );

  useEffect(() => {
    let live = true;
    setSignedBoqUrl(null);
    if (active?.linkedDocPath) {
      void getSignedDocumentUrl(active.linkedDocPath).then(url => {
        if (live) setSignedBoqUrl(url);
      });
    }
    if (active) {
      setSelectedSupplierIds(active.rfqs.map(r => r.supplier_id));
      const cheapest = active.bids[0];
      if (cheapest) {
        selectBidForOffer(cheapest, allSuppliers.length ? allSuppliers : suppliers);
      } else {
        setSelectedBidId('');
        setSupplierRetailXaf('');
        setLocalMarketEstimateXaf('');
        setCatalogMatchInfo(null);
      }
    }
    return () => {
      live = false;
    };
  }, [active?.request.id]);

  const selectedBid: ProcurementBidRow | null = useMemo(
    () => active?.bids.find(b => b.id === selectedBidId) ?? active?.bids[0] ?? null,
    [active, selectedBidId],
  );

  const previewEcon = useMemo(() => {
    if (!selectedBid) return null;
    const retail = Number(supplierRetailXaf) || 0;
    if (retail <= 0) return null;
    const localMkt = Number(localMarketEstimateXaf) || retail;
    return calculateOfferEconomics({
      supplierNetXaf: Number(selectedBid.subtotal_net_xaf),
      supplierRetailXaf: retail,
      localMarketEstimateXaf: localMkt,
      marketBenchmarkXaf: retail,
      deliveryFeeXaf: Number(selectedBid.delivery_fee_xaf),
      taxesXaf: Number(taxesXaf) || 0,
      applyCap,
      payoutSplitMode,
    });
  }, [selectedBid, supplierRetailXaf, localMarketEstimateXaf, taxesXaf, applyCap, payoutSplitMode]);

  const deliveryGate = useMemo(() => {
    if (!active?.delivery) return null;
    return evaluateDeliveryReleaseGate({
      supplierVerifiedAt: active.delivery.supplier_verified_at,
      gwVerifiedAt: active.delivery.gw_verified_at,
      gwSpecMatch: active.delivery.gw_spec_match,
      gwQtyMatch: active.delivery.gw_qty_match,
      clientConfirmedAt: active.delivery.client_confirmed_at,
      clientDisputeReason: active.delivery.client_dispute_reason,
      verificationDeadlineAt: active.delivery.verification_deadline_at,
    });
  }, [active?.delivery]);

  function autoMatchSuppliers() {
    if (!active) return;
    const reqCity = active.request.city.toLowerCase();
    const matched = suppliers
      .filter(s => s.city.toLowerCase().includes(reqCity) || reqCity.includes(s.city.toLowerCase()))
      .slice(0, 5)
      .map(s => s.id);
    setSelectedSupplierIds(matched.length > 0 ? matched : suppliers.slice(0, 3).map(s => s.id));
    setToast(
      fr
        ? `${matched.length || Math.min(3, suppliers.length)} fournisseurs agréés présélectionnés pour ${active.request.city}.`
        : `Auto-matched ${matched.length || Math.min(3, suppliers.length)} approved suppliers in ${active.request.city}.`,
    );
  }

  async function handleAddStandardItem(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !newItemName.trim()) return;
    setBusy(true);
    try {
      await addStandardizedRequestItem({
        requestId: active.request.id,
        category: 'general',
        item_name: newItemName,
        preferred_spec: newItemSpec,
        unit: newItemUnit,
        quantity: Number(newItemQty) || 1,
        indicative_unit_xaf: Number(newItemUnitBench) || 0,
      });
      setNewItemName('');
      setNewItemSpec('');
      setToast(fr ? 'Ligne standardisée ajoutée au RFQ.' : 'Standardized RFQ line added.');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleDispatchRfqs() {
    if (!active || !user?.id || selectedSupplierIds.length === 0) return;
    setBusy(true);
    try {
      await dispatchRfqsToSuppliers({
        requestId: active.request.id,
        supplierIds: selectedSupplierIds,
        notesToSupplier: rfqNotes,
        opsOwnerId: user.id,
      });
      setToast(
        fr
          ? `RFQ envoyé à ${selectedSupplierIds.length} fournisseur(s) sur Groundwork Supplies.`
          : `RFQ dispatched to ${selectedSupplierIds.length} approved supplier(s) in Groundwork Supplies.`,
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogOffPlatformBid(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !user?.id || !offSupplierName.trim() || !Number(offNetXaf)) return;
    setBusy(true);
    try {
      const { bidId } = await recordOffPlatformSupplierBid({
        requestId: active.request.id,
        city: active.request.city,
        supplierName: offSupplierName,
        supplierPhone: offSupplierPhone,
        brandName: offBrand || offSupplierName,
        gradeSpec: offGrade || 'Standard Spec',
        subtotalNetXaf: Number(offNetXaf),
        deliveryFeeXaf: Number(offDeliveryXaf) || 0,
        requestItems: active.items,
        opsOwnerId: user.id,
      });
      setShowOffPlatform(false);
      setOffSupplierName('');
      setOffSupplierPhone('');
      setOffBrand('');
      setOffGrade('');
      setOffNetXaf('');
      setOffDeliveryXaf('0');
      setPayoutSplitMode('100_upfront');
      setSelectedBidId(bidId);
      setToast(
        fr
          ? 'Devis fournisseur hors plateforme enregistré (paiement 100 % avant départ par défaut).'
          : 'Off-platform supplier quote logged (100% upfront default). Select it below to publish the 3-Tier Offer.',
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishOffer() {
    if (!active || !selectedBid || !user?.id || !previewEcon) return;
    setBusy(true);
    try {
      await publishBuyerOffer({
        requestId: active.request.id,
        bid: selectedBid,
        sellerOfRecordName: selectedBid.supplier?.business_name ?? 'Approved Supplier',
        supplierRetailXaf: previewEcon.supplierRetailXaf,
        localMarketEstimateXaf: previewEcon.localMarketEstimateXaf,
        marketEvidenceNotes,
        marketEvidenceUrl,
        taxesXaf: previewEcon.taxesXaf,
        applyCap,
        payoutSplitMode,
        validHours: 48,
        adminUserId: user.id,
      });
      setToast(fr ? 'Offre 3 niveaux publiée (validité max 48h).' : '3-Tier Buyer Offer published (max 48h lock).');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmFunding() {
    if (!active?.quote || !user?.id) return;
    setBusy(true);
    try {
      const winner = suppliers.find(s => s.id === active.quote?.winning_supplier_id);
      await confirmManualFundingAndCreateSettlementPlan({
        quote: active.quote,
        supplier: winner,
        paymentReference: fundingRef,
        adminUserId: user.id,
      });
      setFundingRef('');
      setToast(
        fr
          ? 'Financement confirmé (paiements API différés). Tranche 50 % initiale prête.'
          : 'Funding confirmed manually. Supplier 50% upfront tranche is now eligible.',
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleReleasePayout(payoutId: string) {
    if (!active || !user?.id) return;
    const payout = active.payouts.find(p => p.id === payoutId);
    if (!payout) return;
    setBusy(true);
    try {
      await markSupplierPayoutPaid({
        payout,
        transferReference: payoutRef,
        adminUserId: user.id,
      });
      setPayoutRef('');
      setToast(
        payout.tranche === 'full_100'
          ? '100% upfront Tier-1 corporate bank transfer recorded. Supplier unlocked for dispatch.'
          : payout.tranche === 'upfront_50'
            ? 'Upfront 50% bank transfer recorded. Supplier unlocked for dispatch.'
            : 'Final 50% settled and order posted to Project Financial Ledger.',
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateSupplier(
    supplierId: string,
    patch: {
      kybStatus?: ApprovedSupplierWithMetrics['kyb_status'];
      defaultPayoutSplit?: PayoutSplitMode;
      bankVerified?: boolean;
    },
  ) {
    if (!user?.id) return;
    setBusy(true);
    try {
      await updateSupplierKybFromAdmin({ supplierId, ...patch, adminUserId: user.id });
      setToast(fr ? 'Profil fournisseur mis à jour.' : 'Supplier KYB / payout terms updated.');
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const pendingKybCount = allSuppliers.filter(s => s.kyb_status === 'pending_review' || s.kyb_status === 'draft').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-3 py-1 text-xs font-bold text-brand-green dark:bg-emerald-950/60 dark:text-emerald-300">
            <Package className="size-3.5" />
            Framework v1.1 · Procurement Ops Console
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-brand-near-black dark:text-white">
            {fr ? 'Opérations Achats Matériaux' : 'Materials Procurement Ops'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-brand-border-grey bg-white p-1 dark:border-white/15 dark:bg-[#1a1a1a]">
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={cn(
                'min-h-[38px] rounded-lg px-3.5 text-xs font-bold transition-colors',
                activeTab === 'queue'
                  ? 'bg-brand-green text-white'
                  : 'text-brand-mid-grey hover:text-brand-near-black dark:text-white/70',
              )}
            >
              {fr ? 'Demandes & Offres' : 'Procurement Queue'} ({records.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('suppliers')}
              className={cn(
                'min-h-[38px] rounded-lg px-3.5 text-xs font-bold transition-colors',
                activeTab === 'suppliers'
                  ? 'bg-brand-green text-white'
                  : 'text-brand-mid-grey hover:text-brand-near-black dark:text-white/70',
              )}
            >
              {fr ? 'Fournisseurs & KYB' : 'Suppliers & KYB'} ({allSuppliers.length})
              {pendingKybCount > 0 && (
                <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {pendingKybCount}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRefSheetOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-brand-border-grey bg-white px-4 text-xs font-bold text-brand-near-black hover:bg-brand-off-white dark:border-white/15 dark:bg-[#1a1a1a] dark:text-white"
          >
            <BookOpen className="size-4 text-brand-green" />
            {fr ? 'Grille Prix Référence Douala/Yaoundé' : 'Douala / Yaoundé Reference Price Sheet'}
          </button>
        </div>
      </div>

      {/* Pilot Metrics Summary Strip */}
      {kpis && (
        <div className="mt-6 grid grid-cols-2 gap-3.5 lg:grid-cols-5">
          {[
            {
              label: fr ? 'Économie moy. acheteur' : 'Avg Buyer Savings',
              value: `${kpis.avgBuyerSavingsPct}%`,
              sub: 'Target: ≥ 3–6% vs market',
            },
            {
              label: fr ? 'Taux net Groundwork' : 'Effective Take Rate',
              value: `${kpis.avgEffectiveTakeRatePct}%`,
              sub: 'Uncapped 70/30 Split',
            },
            {
              label: fr ? 'Conversion Devis → Commande' : 'Quote-to-Order',
              value: `${kpis.quoteToOrderConversionPct}%`,
              sub: `${kpis.acceptedOrFundedOrders} funded/approved`,
            },
            {
              label: fr ? 'Participation fournisseurs' : 'Supplier Response Rate',
              value: `${kpis.supplierQuoteParticipationPct}%`,
              sub: `${suppliers.length} approved suppliers`,
            },
            {
              label: fr ? 'Vérifications 24h actives' : 'Active 24h Checks',
              value: String(kpis.active24hVerifications),
              sub: `${kpis.totalRequests} total requests`,
            },
          ].map((card, i) => (
            <div
              key={i}
              className="rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-white/10 dark:bg-[#1a1a1a]"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-mid-grey">
                {card.label}
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-brand-near-black dark:text-white">
                {card.value}
              </p>
              <p className="mt-0.5 text-[11px] text-brand-mid-grey">{card.sub}</p>
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="ml-3">
            <X className="size-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="size-6 animate-spin text-brand-green" />
        </div>
      ) : activeTab === 'suppliers' ? (
        <section className="mt-6 space-y-3">
          {allSuppliers.length === 0 ? (
            <div className="rounded-2xl border border-brand-border-grey bg-white p-10 text-center dark:border-white/10 dark:bg-[#1a1a1a]">
              <Building2 className="mx-auto size-9 text-brand-mid-grey/60" />
              <p className="mt-3 text-base font-semibold text-brand-near-black dark:text-white">
                {fr ? 'Aucun fournisseur inscrit pour le moment.' : 'No suppliers onboarded yet.'}
              </p>
            </div>
          ) : (
            allSuppliers.map(sup => (
              <div
                key={sup.id}
                className="flex flex-col gap-4 rounded-2xl border border-brand-border-grey bg-white p-5 lg:flex-row lg:items-center lg:justify-between dark:border-white/10 dark:bg-[#1a1a1a]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-brand-near-black dark:text-white">
                      {sup.business_name}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase',
                        sup.kyb_status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : sup.kyb_status === 'pending_review'
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-white/75',
                      )}
                    >
                      {sup.kyb_status.replace(/_/g, ' ')}
                    </span>
                    <span className="rounded-full bg-brand-off-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-mid-grey dark:bg-white/10">
                      {sup.catalogItems.length} catalog SKUs
                    </span>
                  </div>
                  <p className="text-xs text-brand-mid-grey">
                    {sup.city} · Legal: {sup.legal_name} · RCCM: {sup.rccm_number || '—'} · NIU:{' '}
                    {sup.niu_number || '—'}
                  </p>
                  <p className="text-xs text-brand-mid-grey">
                    Bank: {sup.bank_name || 'Pending'} ({sup.bank_rib_iban || 'No RIB'}) ·{' '}
                    <strong className={sup.bank_verified ? 'text-emerald-700' : 'text-amber-700'}>
                      {sup.bank_verified ? 'RIB Verified ✓' : 'RIB Unverified'}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Default payout terms"
                    disabled={busy}
                    value={sup.default_payout_split}
                    onChange={e =>
                      void handleUpdateSupplier(sup.id, {
                        defaultPayoutSplit: e.target.value as PayoutSplitMode,
                      })
                    }
                    className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 text-xs font-bold dark:border-white/15 dark:bg-[#141414]"
                  >
                    <option value="50_50">50/50 Split</option>
                    <option value="100_upfront">100% Upfront (Tier-1)</option>
                  </select>

                  {!sup.bank_verified && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateSupplier(sup.id, { bankVerified: true })}
                      className="min-h-[40px] rounded-xl border border-brand-green/40 px-3 text-xs font-bold text-brand-green hover:bg-brand-green/10"
                    >
                      Verify RIB
                    </button>
                  )}

                  {sup.kyb_status !== 'approved' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleUpdateSupplier(sup.id, { kybStatus: 'approved', bankVerified: true })
                      }
                      className="min-h-[40px] rounded-xl bg-brand-green px-4 text-xs font-bold text-white hover:opacity-95"
                    >
                      Approve KYB
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateSupplier(sup.id, { kybStatus: 'suspended' })}
                      className="min-h-[40px] rounded-xl border border-rose-300 px-3 text-xs font-bold text-rose-700 hover:bg-rose-50"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </section>
      ) : records.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-brand-border-grey bg-white p-12 text-center dark:border-white/10 dark:bg-[#1a1a1a]">
          <BarChart3 className="mx-auto size-9 text-brand-mid-grey/60" />
          <p className="mt-3 text-base font-semibold text-brand-near-black dark:text-white">
            {fr ? 'Aucune demande matériaux soumise.' : 'No material requests in queue yet.'}
          </p>
          <p className="mt-1 text-sm text-brand-mid-grey">
            {fr
              ? 'Les demandes soumises depuis /materials ou /work/materials apparaîtront ici.'
              : 'Stage material requests submitted by homeowners or contractors appear here for RFQ standardization.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Request Queue Sidebar */}
          <div className="space-y-2.5 lg:col-span-4">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
              {fr ? `Demandes (${records.length})` : `Request Queue (${records.length})`}
            </p>
            {records.map(rec => {
              const isSelected = active?.request.id === rec.request.id;
              return (
                <button
                  key={rec.request.id}
                  type="button"
                  onClick={() => setSelectedId(rec.request.id)}
                  className={cn(
                    'w-full rounded-2xl border p-4 text-left transition-colors',
                    isSelected
                      ? 'border-brand-green bg-brand-green/[0.05] dark:border-emerald-500/60'
                      : 'border-brand-border-grey bg-white hover:border-brand-green/40 dark:border-white/10 dark:bg-[#1a1a1a]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-brand-green dark:text-emerald-300">
                      {rec.request.request_number}
                    </span>
                    <span className="rounded-full bg-brand-off-white px-2 py-0.5 text-[10px] font-bold uppercase text-brand-mid-grey dark:bg-white/10">
                      {rec.request.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-brand-near-black dark:text-white">
                    {rec.projectName ?? rec.request.city}
                  </p>
                  <p className="mt-0.5 text-xs text-brand-mid-grey">
                    {rec.items.length} lines · {rec.rfqs.length} RFQs · {rec.bids.length} bids
                  </p>
                  <div className="mt-2.5">
                    <OrderProgressStrip status={rec.request.status} role="admin" fr={fr} compact />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Procurement Workspace */}
          {active && (
            <div className="space-y-6 lg:col-span-8">
              {/* Unified Cross-Role 6-Step Progress & Next-Action Cue */}
              <OrderProgressStrip status={active.request.status} role="admin" fr={fr} />

              {/* STEP 1: Split-Screen BOQ Preview + Quick RFQ Line Standardizer */}
              <section className="rounded-2xl border border-brand-border-grey bg-white p-6 dark:border-white/10 dark:bg-[#1a1a1a]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-flex rounded-full bg-brand-green/10 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider text-brand-green dark:text-emerald-300">
                      {fr ? 'Étape 1' : 'Step 1'}
                    </span>
                    <h2 className="mt-1 text-base font-bold text-brand-near-black dark:text-white">
                      {fr ? 'Vérifier les lignes & DQE' : 'Verify Request Lines & BOQ'}
                    </h2>
                    <p className="mt-0.5 text-xs text-brand-mid-grey">
                      {active.request.city} · {active.request.delivery_address}
                    </p>
                  </div>
                  {active.linkedDocName && signedBoqUrl && (
                    <a
                      href={signedBoqUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-green/10 px-3 text-xs font-bold text-brand-green dark:text-emerald-300"
                    >
                      <FileText className="size-3.5" />
                      {active.linkedDocName}
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {/* Left Pane: Attached Project BOQ / Notes */}
                  <div className="rounded-xl border border-brand-border-grey bg-brand-off-white/60 p-3.5 dark:border-white/10 dark:bg-[#141414]">
                    <p className="text-xs font-bold text-brand-near-black dark:text-white">
                      {fr ? 'Source DQE / Notes client' : 'Linked Project BOQ & Request Notes'}
                    </p>
                    <p className="mt-1 text-xs text-brand-mid-grey">
                      Mode: <span className="font-mono font-semibold">{active.request.boq_reference_mode}</span>
                    </p>
                    {active.request.notes && (
                      <p className="mt-2 rounded-lg bg-white p-2.5 text-xs text-brand-near-black dark:bg-[#1a1a1a] dark:text-white/80">
                        {active.request.notes}
                      </p>
                    )}
                    {signedBoqUrl && active.linkedDocName?.toLowerCase().endsWith('.pdf') ? (
                      <iframe
                        src={signedBoqUrl}
                        title="Linked Project BOQ Preview"
                        className="mt-3 h-48 w-full rounded-lg border border-brand-border-grey bg-white"
                      />
                    ) : (
                      <p className="mt-3 text-xs text-brand-mid-grey">
                        {active.linkedDocName
                          ? `Attached file: ${active.linkedDocName}`
                          : 'No standalone BOQ PDF attached; buyer submitted showroom lines.'}
                      </p>
                    )}
                  </div>

                  {/* Right Pane: Standardized Lines + Quick Add */}
                  <div className="space-y-3">
                    <div className="max-h-40 space-y-1.5 overflow-y-auto">
                      {active.items.map(it => (
                        <div
                          key={it.id}
                          className="flex items-center justify-between rounded-lg border border-brand-border-grey px-3 py-2 text-xs dark:border-white/10"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-brand-near-black dark:text-white">
                              {it.item_name}
                            </p>
                            <p className="truncate text-[11px] text-brand-mid-grey">
                              {it.preferred_spec || 'Standard grade'}
                            </p>
                          </div>
                          <span className="ml-2 shrink-0 font-mono font-bold">
                            {it.quantity} {it.unit}
                          </span>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleAddStandardItem} className="space-y-2 rounded-xl border border-dashed border-brand-border-grey p-3 dark:border-white/15">
                      <p className="text-[11px] font-bold uppercase text-brand-mid-grey">
                        {fr ? '+ Ajouter une ligne RFQ standardisée' : '+ Add Standardized RFQ Line'}
                      </p>
                      <input
                        type="text"
                        value={newItemName}
                        onChange={e => setNewItemName(e.target.value)}
                        placeholder="e.g. Portland Cement 42.5R (50kg)"
                        className="min-h-[38px] w-full rounded-lg border border-brand-border-grey bg-transparent px-2.5 text-sm dark:border-white/15"
                      />
                      <input
                        type="text"
                        value={newItemSpec}
                        onChange={e => setNewItemSpec(e.target.value)}
                        placeholder="Spec: Dangote 42.5R or Cimencam"
                        className="min-h-[38px] w-full rounded-lg border border-brand-border-grey bg-transparent px-2.5 text-sm dark:border-white/15"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={newItemQty}
                          onChange={e => setNewItemQty(e.target.value)}
                          placeholder="Qty"
                          className="min-h-[38px] rounded-lg border border-brand-border-grey bg-transparent px-2 text-sm dark:border-white/15"
                        />
                        <input
                          type="text"
                          value={newItemUnit}
                          onChange={e => setNewItemUnit(e.target.value)}
                          placeholder="Unit"
                          className="min-h-[38px] rounded-lg border border-brand-border-grey bg-transparent px-2 text-sm dark:border-white/15"
                        />
                        <button
                          type="submit"
                          disabled={busy || !newItemName.trim()}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-brand-green px-3 text-xs font-bold text-white disabled:opacity-50"
                        >
                          <Plus className="size-3.5" /> Add
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </section>

              {/* STEP 2: 1-Click Auto-Match Approved Suppliers & Dispatch RFQs */}
              <section className="rounded-2xl border border-brand-border-grey bg-white p-6 dark:border-white/10 dark:bg-[#1a1a1a]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-flex rounded-full bg-brand-green/10 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider text-brand-green dark:text-emerald-300">
                      {fr ? 'Étape 2' : 'Step 2'}
                    </span>
                    <h2 className="mt-1 text-base font-bold text-brand-near-black dark:text-white">
                      {fr ? 'Envoyer l’appel d’offres aux fournisseurs' : 'Send RFQ to Approved Suppliers'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={autoMatchSuppliers}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-green/10 px-3 text-xs font-bold text-brand-green hover:bg-brand-green/15 dark:text-emerald-300"
                  >
                    <Sparkles className="size-3.5" />
                    {fr ? 'Auto-sélectionner par ville' : 'Auto-Match Approved Suppliers'}
                  </button>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {suppliers.map(s => {
                    const checked = selectedSupplierIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={cn(
                          'flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-xs',
                          checked
                            ? 'border-brand-green bg-brand-green/[0.04]'
                            : 'border-brand-border-grey dark:border-white/10',
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e =>
                              setSelectedSupplierIds(prev =>
                                e.target.checked ? [...prev, s.id] : prev.filter(id => id !== s.id),
                              )
                            }
                            className="size-4 rounded text-brand-green"
                          />
                          <div>
                            <p className="font-bold text-brand-near-black dark:text-white">{s.business_name}</p>
                            <p className="text-[11px] text-brand-mid-grey">{s.city}</p>
                          </div>
                        </div>
                        <span className="rounded-full bg-brand-off-white px-2 py-0.5 font-mono text-[10px] font-bold text-brand-near-black dark:bg-white/10 dark:text-white">
                          {s.reliabilityPct !== null ? `${s.reliabilityPct}% Rel.` : 'New Partner'}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={rfqNotes}
                    onChange={e => setRfqNotes(e.target.value)}
                    placeholder="Instructions to suppliers (e.g. brand lock required, 24h quote deadline)..."
                    className="min-h-[42px] flex-1 rounded-xl border border-brand-border-grey bg-transparent px-3 text-sm dark:border-white/15"
                  />
                  <button
                    type="button"
                    disabled={busy || selectedSupplierIds.length === 0}
                    onClick={handleDispatchRfqs}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-brand-green px-5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    <Send className="size-3.5" />
                    Dispatch RFQs ({selectedSupplierIds.length})
                  </button>
                </div>
              </section>

              {/* STEP 3: Normalized Bid Comparison & 3-Tier Uncapped 70/30 Offer Publisher */}
              <section className="rounded-2xl border border-brand-border-grey bg-white p-6 dark:border-white/10 dark:bg-[#1a1a1a]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-flex rounded-full bg-brand-green/10 px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider text-brand-green dark:text-emerald-300">
                      {fr ? 'Étape 3' : 'Step 3'}
                    </span>
                    <h2 className="mt-1 text-base font-bold text-brand-near-black dark:text-white">
                      {fr ? 'Comparer les devis & Publier l’offre 3 niveaux (Max 48h)' : 'Compare Quotes & Publish 3-Tier Offer (Max 48h)'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowOffPlatform(v => !v)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-brand-green/40 bg-brand-green/[0.05] px-3 text-xs font-bold text-brand-green hover:bg-brand-green/10 dark:text-emerald-300"
                  >
                    <Plus className="size-3.5" />
                    {fr ? 'Saisir devis hors plateforme (100 %)' : 'Log Off-Platform Quote (100% Upfront)'}
                  </button>
                </div>

                {showOffPlatform && (
                  <form
                    onSubmit={handleLogOffPlatformBid}
                    className="mt-4 space-y-3 rounded-2xl border border-amber-300/70 bg-amber-50/50 p-4 dark:border-amber-700/50 dark:bg-amber-950/20"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        {fr
                          ? 'Fournisseur non partenaire / carrière (ex. sable, gravier, Cogeni) — 100 % avant départ'
                          : 'Unpartnered / On-Demand Supplier Quote (e.g. Quarry / Distributor) — Defaults to 100% Upfront'}
                      </p>
                      <button type="button" onClick={() => setShowOffPlatform(false)} className="text-amber-800 dark:text-amber-300">
                        <X className="size-4" />
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      <input
                        required
                        value={offSupplierName}
                        onChange={e => setOffSupplierName(e.target.value)}
                        placeholder={fr ? 'Nom du fournisseur / carrière *' : 'Supplier / Quarry Name *'}
                        className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                      />
                      <input
                        value={offSupplierPhone}
                        onChange={e => setOffSupplierPhone(e.target.value)}
                        placeholder={fr ? 'Téléphone WhatsApp' : 'WhatsApp / Phone'}
                        className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                      />
                      <input
                        required
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={offNetXaf}
                        onChange={e => setOffNetXaf(e.target.value)}
                        placeholder={fr ? 'Prix net négocié (XAF) *' : 'Negotiated Net Price (XAF) *'}
                        className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 font-mono text-sm font-bold dark:border-white/15 dark:bg-[#1a1a1a]"
                      />
                      <input
                        value={offBrand}
                        onChange={e => setOffBrand(e.target.value)}
                        placeholder={fr ? 'Marque (ex. Dangote / Sanaga)' : 'Brand (e.g. Dangote / Sanaga)'}
                        className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                      />
                      <input
                        value={offGrade}
                        onChange={e => setOffGrade(e.target.value)}
                        placeholder={fr ? 'Grade / Spec (ex. 42.5R / 5/15)' : 'Grade / Spec (e.g. 42.5R / 5/15)'}
                        className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                      />
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={offDeliveryXaf}
                        onChange={e => setOffDeliveryXaf(e.target.value)}
                        placeholder={fr ? 'Livraison camion (XAF)' : 'Truck Delivery Fee (XAF)'}
                        className="min-h-[40px] rounded-xl border border-brand-border-grey bg-white px-3 font-mono text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !offSupplierName.trim() || !Number(offNetXaf)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-green px-4 text-xs font-bold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-3.5" />
                      {fr ? 'Enregistrer ce devis (100 % avant départ)' : 'Save Off-Platform Quote (100% Upfront)'}
                    </button>
                  </form>
                )}

                {active.bids.length === 0 ? (
                  <p className="mt-3 text-xs font-medium text-brand-mid-grey">
                    {fr ? 'En attente des devis fournisseurs…' : 'Waiting for supplier quotes…'}
                  </p>
                ) : (
                  <div className="mt-3 space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {active.bids.map(bid => {
                        const sup = suppliers.find(s => s.id === bid.supplier_id);
                        const isPicked = selectedBid?.id === bid.id;
                        return (
                          <button
                            key={bid.id}
                            type="button"
                            onClick={() => selectBidForOffer(bid, allSuppliers.length ? allSuppliers : suppliers)}
                            className={cn(
                              'rounded-xl border p-3.5 text-left transition-colors',
                              isPicked
                                ? 'border-brand-green bg-brand-green/[0.05]'
                                : 'border-brand-border-grey dark:border-white/10',
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-sm font-bold text-brand-near-black dark:text-white">
                                <Building2 className="size-4 text-brand-green" />
                                {bid.supplier?.business_name ?? 'Supplier'}
                              </span>
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                {sup?.reliabilityPct !== null && sup?.reliabilityPct !== undefined
                                  ? `${sup.reliabilityPct}% On-Spec`
                                  : 'Approved'}
                              </span>
                            </div>
                            <p className="mt-2 font-mono text-base font-extrabold text-brand-green dark:text-emerald-300">
                              Net: {formatXaf(Number(bid.subtotal_net_xaf))}
                            </p>
                            <p className="text-xs text-brand-mid-grey">
                              Delivery: {formatXaf(Number(bid.delivery_fee_xaf))} · Lead: {bid.lead_time_label} ·{' '}
                              {sup?.default_payout_split === '100_upfront' ? '100% Upfront' : '50/50 Split'}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {/* 3-Tier Inputs & Live 70/30 Math */}
                    {selectedBid && (
                      <div className="rounded-2xl border border-brand-border-grey bg-brand-off-white/50 p-4 dark:border-white/10 dark:bg-[#141414]">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block">
                            <span className="text-xs font-semibold">1. Local Market Price Estimate (XAF)</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              value={localMarketEstimateXaf}
                              onChange={e => setLocalMarketEstimateXaf(e.target.value)}
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-brand-border-grey bg-white px-3 font-mono text-base font-bold dark:border-white/15 dark:bg-[#1a1a1a]"
                            />
                          </label>
                          <label className="block">
                            <span className="flex items-center justify-between gap-1 text-xs font-semibold">
                              <span>2. Supplier Catalog Retail Price (XAF — Benchmark)</span>
                              {catalogMatchInfo && catalogMatchInfo.matchedLines > 0 && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  Auto-matched {catalogMatchInfo.matchedLines}/{catalogMatchInfo.totalLines} catalog SKUs
                                </span>
                              )}
                            </span>
                            <input
                              type="number"
                              inputMode="numeric"
                              value={supplierRetailXaf}
                              onChange={e => setSupplierRetailXaf(e.target.value)}
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-brand-border-grey bg-white px-3 font-mono text-base font-bold dark:border-white/15 dark:bg-[#1a1a1a]"
                            />
                          </label>
                          <label className="block">
                            <span className="text-xs font-semibold">Supplier Payout Terms</span>
                            <select
                              value={payoutSplitMode}
                              onChange={e => setPayoutSplitMode(e.target.value as PayoutSplitMode)}
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-brand-border-grey bg-white px-3 text-sm font-semibold dark:border-white/15 dark:bg-[#1a1a1a]"
                            >
                              <option value="50_50">50/50 Split (Default Pilot Terms)</option>
                              <option value="100_upfront">100% Upfront (Tier-1 Distributor e.g. Cogeni)</option>
                            </select>
                          </label>
                          <label className="block">
                            <span className="text-xs font-semibold">Separate Taxes (XAF, optional)</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              value={taxesXaf}
                              onChange={e => setTaxesXaf(e.target.value)}
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-brand-border-grey bg-white px-3 font-mono text-base dark:border-white/15 dark:bg-[#1a1a1a]"
                            />
                          </label>
                          <label className="flex cursor-pointer items-center gap-2 sm:col-span-2">
                            <input
                              type="checkbox"
                              checked={applyCap}
                              onChange={e => setApplyCap(e.target.checked)}
                              className="size-4 rounded text-brand-green"
                            />
                            <span className="text-xs font-semibold text-brand-near-black dark:text-white/85">
                              Optional: cap Groundwork share at 3% (default: uncapped 70/30 split)
                            </span>
                          </label>
                          <label className="block sm:col-span-2">
                            <span className="text-xs font-semibold">
                              Local Retail Benchmark &amp; Brand Confirmation Notes
                            </span>
                            <input
                              type="text"
                              value={marketEvidenceNotes}
                              onChange={e => setMarketEvidenceNotes(e.target.value)}
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-brand-border-grey bg-white px-3 text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                            />
                          </label>
                          <label className="block sm:col-span-2">
                            <span className="text-xs font-semibold">Evidence Link (optional URL)</span>
                            <input
                              type="url"
                              value={marketEvidenceUrl}
                              onChange={e => setMarketEvidenceUrl(e.target.value)}
                              placeholder="https://..."
                              className="mt-1 min-h-[40px] w-full rounded-xl border border-brand-border-grey bg-white px-3 text-sm dark:border-white/15 dark:bg-[#1a1a1a]"
                            />
                          </label>
                        </div>

                        {previewEcon && (
                          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-white p-3 text-xs sm:grid-cols-4 dark:bg-[#1a1a1a]">
                            <div>
                              <p className="text-brand-mid-grey">Savings Pool</p>
                              <p className="font-mono font-bold">{formatXaf(previewEcon.verifiedSavingsPoolXaf)}</p>
                            </div>
                            <div>
                              <p className="text-emerald-700 dark:text-emerald-300">Buyer 70% Share</p>
                              <p className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                {formatXaf(previewEcon.buyerSavingsShareXaf)} ({previewEcon.buyerSavingsPct}%)
                              </p>
                            </div>
                            <div>
                              <p className="text-brand-mid-grey">
                                GW Share {previewEcon.capApplied ? '(3% Cap)' : '(30%)'}
                              </p>
                              <p className="font-mono font-bold">
                                {formatXaf(previewEcon.groundworkRevenueXaf)} ({previewEcon.effectiveTakeRatePct}%)
                              </p>
                            </div>
                            <div>
                              <p className="text-brand-mid-grey">3. Groundwork Price</p>
                              <p className="font-mono font-extrabold text-brand-green dark:text-emerald-300">
                                {formatXaf(previewEcon.buyerTotalXaf)} ({formatUsd(previewEcon.buyerTotalUsd)})
                              </p>
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={busy || !previewEcon || !marketEvidenceNotes.trim()}
                          onClick={handlePublishOffer}
                          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-green px-5 text-sm font-bold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="size-4" />
                          Publish 3-Tier Offer (Max 48h Lock · Seller: {selectedBid.supplier?.business_name})
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* STEP D: Deferred Funding Confirmation & 50/50 Corporate Bank Settlement */}
              {active.quote && (
                <section className="rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-brand-mid-grey">
                    <Landmark className="size-4 text-brand-green" />
                    4. Funding Gate (Payments API Deferred) & 50/50 Bank Settlement
                  </h2>

                  {active.quote.funding_status === 'pending' ? (
                    <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                      <input
                        type="text"
                        value={fundingRef}
                        onChange={e => setFundingRef(e.target.value)}
                        placeholder="Wire / ACH / SEPA confirmation reference..."
                        className="min-h-[44px] flex-1 rounded-xl border border-brand-border-grey bg-transparent px-3 text-sm dark:border-white/15"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleConfirmFunding}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-green px-5 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <ShieldCheck className="size-4" />
                        Confirm Funding (Manual)
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Funding confirmed ({active.quote.payment_reference ?? 'Manual Wire'}).
                      </p>

                      {active.payouts.length > 0 && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {active.payouts.map(p => {
                            const isFinal = p.tranche === 'final_50';
                            const blocked = isFinal && (!deliveryGate || !deliveryGate.canReleaseFinal50);
                            return (
                              <div
                                key={p.id}
                                className="rounded-xl border border-brand-border-grey p-3.5 dark:border-white/10"
                              >
                                <div className="flex items-center justify-between text-xs font-bold">
                                  <span>
                                    {p.tranche === 'full_100'
                                      ? '100% Upfront (Tier-1 Distributor)'
                                      : isFinal
                                        ? 'Final 50% Settlement'
                                        : 'Upfront 50% Mobilization'}
                                  </span>
                                  <span className="uppercase text-brand-green">{p.status}</span>
                                </div>
                                <p className="mt-1 font-mono text-base font-extrabold">
                                  {formatXaf(Number(p.amount_xaf))}
                                </p>
                                <p className="mt-0.5 text-[11px] text-brand-mid-grey">
                                  {p.bank_name ?? 'Corporate XAF Bank'} · {p.bank_rib_iban ?? 'RIB on file'}
                                </p>
                                {p.status !== 'paid' && (
                                  <div className="mt-3 space-y-2">
                                    <input
                                      type="text"
                                      value={payoutRef}
                                      onChange={e => setPayoutRef(e.target.value)}
                                      placeholder="XAF bank transfer ref..."
                                      className="min-h-[38px] w-full rounded-lg border border-brand-border-grey bg-transparent px-2.5 text-xs dark:border-white/15"
                                    />
                                    <button
                                      type="button"
                                      disabled={busy || blocked}
                                      onClick={() => handleReleasePayout(p.id)}
                                      className="min-h-[40px] w-full rounded-lg bg-brand-green px-3 text-xs font-bold text-white disabled:opacity-45"
                                    >
                                      {blocked
                                        ? `Locked (${deliveryGate?.reason ?? 'awaiting 24h verification'})`
                                        : 'Record Corporate Bank Transfer'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Douala / Yaoundé Weekly Reference Price Sheet Drawer */}
      {refSheetOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl dark:bg-[#141414]">
            <div className="flex items-center justify-between border-b border-brand-border-grey px-5 py-4 dark:border-white/10">
              <div>
                <h3 className="text-base font-bold text-brand-near-black dark:text-white">
                  Douala / Yaoundé Reference Sheet
                </h3>
                <p className="text-xs text-brand-mid-grey">
                  Click any benchmark to pre-fill standardizer or evidence notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRefSheetOpen(false)}
                className="flex size-9 items-center justify-center rounded-lg hover:bg-brand-off-white dark:hover:bg-white/10"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {CAMEROON_REFERENCE_PRICES.map(item => {
                const city = active?.request.city ?? 'Douala';
                const unitPrice = benchmarkUnitPriceForCity(item, city);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-brand-border-grey p-3.5 dark:border-white/10"
                  >
                    <p className="text-sm font-bold text-brand-near-black dark:text-white">
                      {fr ? item.nameFr : item.nameEn}
                    </p>
                    <p className="text-xs text-brand-mid-grey">{item.preferredSpec}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-brand-green dark:text-emerald-300">
                        {formatXaf(unitPrice)} / {item.unit} ({city})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNewItemName(item.nameEn);
                          setNewItemSpec(item.preferredSpec);
                          setNewItemUnit(item.unit);
                          setNewItemQty(String(item.defaultQty));
                          setNewItemUnitBench(String(unitPrice));
                          setMarketEvidenceNotes(item.marketSourceNote);
                          setRefSheetOpen(false);
                        }}
                        className="rounded-lg bg-brand-green/10 px-2.5 py-1 text-xs font-bold text-brand-green"
                      >
                        Use in Form
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
