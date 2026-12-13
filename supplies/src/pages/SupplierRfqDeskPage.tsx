import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { kybStatusLabel, useI18n } from '@/i18n';
import { formatXaf } from '@/lib/suppliers';
import {
  fetchSupplierRfqs,
  submitSupplierBid,
  type ProcurementRfq,
} from '@/lib/procurement';
import { OrderProgressStrip } from '@/components/OrderProgressStrip';

const BRAND_CHIPS = ['Dangote', 'Cimencam', 'Prometal', 'Alucam', 'Local Quarry', 'Other'] as const;

interface BidLineDraft {
  request_item_id: string | null;
  item_name: string;
  unit: string;
  quantity: number;
  brand_name: string;
  grade_spec: string;
  unit_net_xaf: string;
}

export default function SupplierRfqDeskPage() {
  const { session, mySupplier, isSupplier, isAdmin } = useAuth();
  const { lang } = useI18n();
  const isFr = lang === 'fr';
  const [rfqs, setRfqs] = useState<ProcurementRfq[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeBidRfqId, setActiveBidRfqId] = useState<string | null>(null);
  const [bidLines, setBidLines] = useState<BidLineDraft[]>([]);
  const [stockConfirmed, setStockConfirmed] = useState(false);
  const [deliveryFeeXaf, setDeliveryFeeXaf] = useState('0');
  const [leadTime, setLeadTime] = useState('24 hours');
  const [supplierNotes, setSupplierNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!mySupplier?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRfqs(await fetchSupplierRfqs(mySupplier.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load RFQs.');
    } finally {
      setLoading(false);
    }
  }, [mySupplier?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!session || (!isSupplier && !isAdmin)) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[#E2E5E1] bg-white p-6 text-center shadow-xs">
        <span className="inline-flex rounded-full bg-[#E6F3F1] px-3 py-1 text-[11px] font-extrabold text-[#006B5E]">
          {isFr ? 'Application Partenaire Fournisseur' : 'Dedicated Supplier Partner App'}
        </span>
        <ClipboardList className="mx-auto mt-3 size-10 text-[#006B5E]" />
        <h1 className="mt-2 text-xl font-black text-[#122D2B]">
          {isFr ? 'Groundwork Supplies · Portail Fournisseur' : 'Groundwork Supplies · Supplier Partner App'}
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[#6F7F7D]">
          {isFr
            ? 'Fixez votre prix net projet en XAF. 0 % de commission, commandes financées avant départ camion et paiement bancaire 50/50.'
            : 'Set the net project price that works for your business. Zero listing fees, zero sales commission, funded stage orders, and 50/50 corporate bank settlements.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Link
            to="/auth/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#122D2B] px-5 text-xs font-extrabold text-white"
          >
            {isFr ? 'Connexion Fournisseur' : 'Supplier Sign In'}
          </Link>
          <Link
            to="/auth/supplier-signup"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#006B5E] px-5 text-xs font-extrabold text-white"
          >
            {isFr ? 'Devenir Fournisseur Agréé' : 'Register Your Depot →'}
          </Link>
        </div>
      </div>
    );
  }

  const openRfqs = rfqs.filter(r => r.status === 'open' || r.status === 'bid_submitted');
  const wonCount = rfqs.filter(r => r.status === 'won').length;

  function startBid(rfq: ProcurementRfq) {
    setActiveBidRfqId(rfq.id);
    setStockConfirmed(false);
    setDeliveryFeeXaf(String(mySupplier?.delivery_fee_xaf ?? 0));
    setLeadTime(mySupplier?.lead_time_label || '24 hours');
    setSupplierNotes('');
    setBidLines(
      (rfq.request?.items ?? []).map(item => ({
        request_item_id: item.id,
        item_name: item.item_name,
        unit: item.unit,
        quantity: item.quantity,
        brand_name: '',
        grade_spec: item.preferred_spec || '',
        unit_net_xaf: item.indicative_unit_xaf > 0 ? String(Math.round(item.indicative_unit_xaf * 0.92)) : '',
      })),
    );
    setError(null);
  }

  async function handleSubmitBid(e: React.FormEvent, rfq: ProcurementRfq) {
    e.preventDefault();
    if (!mySupplier?.id || !rfq.request) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await submitSupplierBid({
        rfqId: rfq.id,
        requestId: rfq.request_id,
        supplierId: mySupplier.id,
        stockConfirmed,
        deliveryFeeXaf: Number(deliveryFeeXaf) || 0,
        leadTimeLabel: leadTime,
        supplierNotes,
        items: bidLines.map(l => ({
          request_item_id: l.request_item_id,
          item_name: l.item_name,
          brand_name: l.brand_name,
          grade_spec: l.grade_spec,
          unit: l.unit,
          quantity: l.quantity,
          unit_net_xaf: Number(l.unit_net_xaf) || 0,
        })),
      });
      setActiveBidRfqId(null);
      setNotice(
        isFr
          ? 'Offre nette soumise ! Vous recevrez 100 % de votre prix net si votre offre est retenue.'
          : 'Net project quote submitted! You receive 100% of your quoted price when selected and funded.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit net quote.');
    } finally {
      setBusy(false);
    }
  }

  const bidSubtotal = bidLines.reduce(
    (sum, l) => sum + l.quantity * Math.max(0, Number(l.unit_net_xaf) || 0),
    0,
  );
  const bidTotal = bidSubtotal + Math.max(0, Number(deliveryFeeXaf) || 0);

  return (
    <div className="space-y-5">
      <section className="card-dark-grad rounded-2xl p-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1 text-[11px] font-bold text-[#B9DDD7]">
              <ShieldCheck className="size-3.5" />
              {mySupplier?.trade_name || mySupplier?.legal_name || (isFr ? 'Portail Fournisseur' : 'Supplier Portal')} · KYB {kybStatusLabel(mySupplier?.kyb_status, isFr)}
            </span>
            <h1 className="mt-2 text-2xl font-black tracking-tight">
              {isFr ? 'Appels d’offres ouverts' : 'Open RFQs'}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-white/90">
              <span className="rounded-full bg-white/15 px-2.5 py-0.5">0% Commission</span>
              <span>·</span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5">1. {isFr ? 'Marque' : 'Brand'}</span>
              <span>→</span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5">2. {isFr ? 'Prix net' : 'Net Price'}</span>
              <span>→</span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5">3. {isFr ? 'Envoyer' : 'Submit'}</span>
            </div>
          </div>
          <Link
            to="/dispatch"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/15 px-4 text-xs font-extrabold text-white hover:bg-white/25"
          >
            <Truck className="size-4" />
            {isFr ? `Livraisons gagnées (${wonCount})` : `Funded Dispatch (${wonCount})`} →
          </Link>
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-[#B9DDD7] bg-[#E6F3F1] px-4 py-3 text-xs font-bold text-[#006B5E]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-xs font-bold text-[#B42318]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-14 text-[#6F7F7D]">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : openRfqs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E5E1] bg-white p-10 text-center">
          <p className="text-sm font-bold text-[#122D2B]">
            {isFr ? 'Aucun appel d’offres ouvert pour le moment.' : 'No open RFQs right now.'}
          </p>
          <p className="mt-1 text-xs text-[#6F7F7D]">
            {isFr ? 'Gardez votre ' : 'Keep your '}
            <Link to="/catalog" className="font-bold text-[#006B5E] underline">
              {isFr ? 'Répertoire Stock' : 'Stock Directory'}
            </Link>
            {isFr
              ? ' à jour pour recevoir les demandes de votre ville.'
              : ' up to date so Groundwork Ops sends matching stage RFQs in your city.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {openRfqs.map(rfq => {
            const req = rfq.request;
            const isEditing = activeBidRfqId === rfq.id;
            return (
              <article key={rfq.id} className="rounded-2xl border border-[#E2E5E1] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mono text-xs font-black text-[#122D2B]">
                        {req?.request_number || rfq.request_id.slice(0, 8)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          rfq.status === 'bid_submitted'
                            ? 'bg-[#E6F3F1] text-[#006B5E]'
                            : 'bg-[#FEF5E4] text-[#9A5B00]'
                        }`}
                      >
                        {rfq.status === 'bid_submitted'
                          ? (isFr ? 'Devis net envoyé ✓' : 'Net Quote Submitted ✓')
                          : (isFr ? 'Ouvert au devis' : 'Open for Net Quote')}
                      </span>
                    </div>
                    <h2 className="mt-1 text-sm font-black text-[#122D2B]">
                      {req?.city} · {req?.delivery_address || (isFr ? 'Adresse confirmée au financement' : 'Site address confirmed on funding')}
                    </h2>
                    {rfq.notes_to_supplier && (
                      <p className="mt-0.5 text-xs text-[#6F7F7D]">{isFr ? 'Notes Ops :' : 'Ops:'} {rfq.notes_to_supplier}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/ops-chat?request=${rfq.request_id}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E2E5E1] bg-white px-3.5 text-xs font-extrabold text-[#122D2B] hover:border-[#006B5E]"
                    >
                      <MessageSquare className="size-3.5 text-[#006B5E]" />
                      {isFr ? 'Chat Ops' : 'Ops Chat'}
                    </Link>
                    {rfq.status === 'open' && !isEditing && (
                      <button
                        type="button"
                        onClick={() => startBid(rfq)}
                        className="min-h-[44px] rounded-xl bg-[#006B5E] px-4 text-xs font-extrabold text-white hover:bg-[#00574D]"
                      >
                        {isFr ? 'Saisir mon prix net →' : 'Quote Net Price →'}
                      </button>
                    )}
                  </div>

                  {rfq.bid && (
                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase text-[#6F7F7D]">
                        {isFr ? 'Votre prix net (100 %)' : 'Your Net Quote (100%)'}
                      </div>
                      <div className="mono text-base font-black text-[#006B5E]">{formatXaf(rfq.bid.total_net_xaf)}</div>
                    </div>
                  )}
                </div>

                {!isEditing && req?.status && (
                  <div className="mt-3">
                    <OrderProgressStrip status={req.status} isFr={isFr} />
                  </div>
                )}

                {!isEditing && (
                  <div className="mt-3 divide-y divide-[#E2E5E1] rounded-xl border border-[#E2E5E1] bg-[#F6F7F4]">
                    {(req?.items ?? []).map(item => (
                      <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div>
                          <span className="font-bold text-[#122D2B]">{item.item_name}</span>
                          {item.preferred_spec && <span className="ml-2 text-[#6F7F7D]">({item.preferred_spec})</span>}
                        </div>
                        <span className="mono shrink-0 font-extrabold text-[#122D2B]">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* WhatsApp-Simple Mobile Quote Form with Quick Brand Chips */}
                {isEditing && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#B9DDD7] bg-[#E6F3F1]/60 px-3 py-2 text-[11px] font-bold text-[#122D2B]">
                    <span>{isFr ? 'Prix inférieur au tarif magasin' : 'Quote below store retail'}</span>
                    <span>·</span>
                    <span className="text-[#006B5E]">{isFr ? '100 % pour vous · 0 % commission' : '100% yours · 0% commission'}</span>
                    <span>·</span>
                    <span>{isFr ? 'Validité 48h max' : '48h max'}</span>
                  </div>
                )}
                {isEditing && (
                  <form onSubmit={e => void handleSubmitBid(e, rfq)} className="mt-4 space-y-3 rounded-2xl border border-[#B9DDD7] bg-[#F6F7F4] p-3.5 sm:p-4">
                    <div className="text-xs font-extrabold text-[#122D2B]">
                      {isFr
                        ? 'Sélectionnez la marque, le grade et votre prix net unitaire (XAF)'
                        : 'Tap a brand chip, confirm grade/spec, and enter your net unit XAF price'}
                    </div>

                    <div className="space-y-3">
                      {bidLines.map((line, idx) => (
                        <div key={idx} className="rounded-xl border border-[#E2E5E1] bg-white p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#122D2B]">
                            <span>{line.item_name}</span>
                            <span className="mono rounded-full bg-[#E6F3F1] px-2.5 py-0.5 text-[#006B5E]">
                              {line.quantity} {line.unit}
                            </span>
                          </div>

                          {/* 1-Tap Brand Preset Chips */}
                          <div className="flex flex-wrap gap-1.5">
                            {BRAND_CHIPS.map(chip => {
                              const active = line.brand_name === chip;
                              return (
                                <button
                                  key={chip}
                                  type="button"
                                  onClick={() =>
                                    setBidLines(prev =>
                                      prev.map((x, i) => (i === idx ? { ...x, brand_name: chip === 'Other' ? '' : chip } : x)),
                                    )
                                  }
                                  className={`min-h-[34px] rounded-full px-3 text-[11px] font-bold transition-colors ${
                                    active
                                      ? 'bg-[#122D2B] text-white'
                                      : 'border border-[#E2E5E1] bg-[#F6F7F4] text-[#4A5A58]'
                                  }`}
                                >
                                  {chip === 'Local Quarry'
                                    ? (isFr ? 'Carrière locale' : 'Local Quarry')
                                    : chip === 'Other'
                                      ? (isFr ? 'Autre' : 'Other')
                                      : chip}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid gap-2 sm:grid-cols-3">
                            <input
                              required
                              value={line.brand_name}
                              onChange={e =>
                                setBidLines(prev => prev.map((x, i) => (i === idx ? { ...x, brand_name: e.target.value } : x)))
                              }
                              placeholder={isFr ? 'Marque exacte *' : 'Exact brand *'}
                              className="min-h-[44px] rounded-lg border border-[#E2E5E1] px-3 text-sm"
                            />
                            <input
                              required
                              value={line.grade_spec}
                              onChange={e =>
                                setBidLines(prev => prev.map((x, i) => (i === idx ? { ...x, grade_spec: e.target.value } : x)))
                              }
                              placeholder={isFr ? 'Grade / spécification *' : 'Grade / spec *'}
                              className="min-h-[44px] rounded-lg border border-[#E2E5E1] px-3 text-sm"
                            />
                            <input
                              required
                              type="number"
                              inputMode="numeric"
                              min={1}
                              value={line.unit_net_xaf}
                              onChange={e =>
                                setBidLines(prev => prev.map((x, i) => (i === idx ? { ...x, unit_net_xaf: e.target.value } : x)))
                              }
                              placeholder={isFr ? 'Prix net / unité (XAF) *' : 'Net XAF / unit *'}
                              className="mono min-h-[44px] rounded-lg border border-[#006B5E] px-3 text-sm font-black"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#4A5A58]">
                          {isFr ? 'Frais de livraison camion (XAF)' : 'Truck Delivery Fee (XAF)'}
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={deliveryFeeXaf}
                          onChange={e => setDeliveryFeeXaf(e.target.value)}
                          className="mono min-h-[44px] w-full rounded-lg border border-[#E2E5E1] bg-white px-3 text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-[#4A5A58]">
                          {isFr ? 'Délai de livraison après financement' : 'Dispatch Lead Time After Funding'}
                        </label>
                        <select
                          value={leadTime}
                          onChange={e => setLeadTime(e.target.value)}
                          className="min-h-[44px] w-full rounded-lg border border-[#E2E5E1] bg-white px-3 text-sm font-semibold"
                        >
                          <option value="Same day">{isFr ? 'Même jour' : 'Same day'}</option>
                          <option value="24 hours">{isFr ? '24 heures' : '24 hours'}</option>
                          <option value="24–48h">24–48h</option>
                          <option value="3–5 business days">{isFr ? '3–5 jours ouvrés' : '3–5 business days'}</option>
                        </select>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={supplierNotes}
                      onChange={e => setSupplierNotes(e.target.value)}
                      placeholder={isFr ? 'Notes garantie, conditions de déchargement...' : 'Warranty terms, offload notes, or batch remarks...'}
                      className="w-full rounded-xl border border-[#E2E5E1] bg-white p-3 text-sm"
                    />

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#B9DDD7] bg-white p-3 text-xs font-semibold text-[#122D2B]">
                      <input
                        type="checkbox"
                        checked={stockConfirmed}
                        onChange={e => setStockConfirmed(e.target.checked)}
                        className="mt-0.5 size-4 accent-[#006B5E]"
                      />
                      <span>
                        {isFr
                          ? 'Je confirme la disponibilité physique du stock pour les marques et grades indiqués et j’accepte de facturer en tant que vendeur avec photos de chargement + vérification chantier 24h.'
                          : 'I confirm 100% physical stock for the exact brands & grades above, will issue our commercial invoice as Seller of Record, and agree to depot loading photos + 24h on-site verification.'}
                      </span>
                    </label>

                    {/* Sticky Net Total Bar */}
                    <div className="sticky bottom-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#122D2B] p-3.5 text-white shadow-lg">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wide text-[#9ED3C7]">
                          {isFr ? 'Votre total net (100 % · 0 % commission)' : 'Your Net Total (100% Yours · 0% Commission)'}
                        </div>
                        <div className="mono text-lg font-black">{formatXaf(bidTotal)}</div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveBidRfqId(null)}
                          className="min-h-[42px] rounded-xl bg-white/15 px-3.5 text-xs font-bold text-white"
                        >
                          {isFr ? 'Annuler' : 'Cancel'}
                        </button>
                        <button
                          type="submit"
                          disabled={busy || !stockConfirmed}
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#006B5E] px-4 text-xs font-extrabold text-white hover:bg-[#00574D] disabled:opacity-45"
                        >
                          {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                          {isFr ? 'Envoyer le devis net' : 'Submit Net Quote'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
