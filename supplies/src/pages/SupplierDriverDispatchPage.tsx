import { useCallback, useEffect, useState } from 'react';
import { Camera, CheckCircle2, Clock, FileText, Loader2, Truck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/i18n';
import { formatCountdown } from '@/lib/payment-adapter';
import {
  fetchSupplierRfqs,
  PROCUREMENT_STATUS_META,
  supplierSubmitDispatch,
  supplierSubmitOnSiteDeliveryProof,
  type ProcurementRfq,
} from '@/lib/procurement';
import { supabase } from '@/lib/supabase';
import { uploadSupplierAsset } from '@/lib/suppliers';
import { OrderProgressStrip } from '@/components/OrderProgressStrip';

/**
 * Dedicated 2-Step Driver & Dispatch Screen for Supplier-Only App.
 * Intentionally hides bank details and margin/pricing noise so depot dispatchers
 * and truck drivers can snap depot loading photos and site offload proof in seconds.
 */
export default function SupplierDriverDispatchPage() {
  const { mySupplier } = useAuth();
  const { lang } = useI18n();
  const isFr = lang === 'fr';
  const [wonRfqs, setWonRfqs] = useState<ProcurementRfq[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [truckPlate, setTruckPlate] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState<File[]>([]);
  const [proofPhotos, setProofPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!mySupplier?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const all = await fetchSupplierRfqs(mySupplier.id);
      setWonRfqs(all.filter(r => r.status === 'won'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load funded dispatches.');
    } finally {
      setLoading(false);
    }
  }, [mySupplier?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStep1Dispatch(e: React.FormEvent, rfq: ProcurementRfq) {
    e.preventDefault();
    if (!rfq.request?.delivery?.id) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (invoiceFile || invoiceNumber.trim()) {
        const invoiceUrl = invoiceFile ? await uploadSupplierAsset('seller-invoice', invoiceFile) : null;
        await supabase
          .from('procurement_deliveries')
          .update({
            seller_invoice_number: invoiceNumber.trim() || null,
            ...(invoiceUrl ? { seller_invoice_url: invoiceUrl } : {}),
          })
          .eq('id', rfq.request.delivery.id);
      }

      await supplierSubmitDispatch({
        requestId: rfq.request_id,
        deliveryId: rfq.request.delivery.id,
        driverName,
        driverPhone,
        truckPlate,
        loadingPhotos,
      });
      setActiveId(null);
      setDriverName('');
      setDriverPhone('');
      setTruckPlate('');
      setInvoiceNumber('');
      setInvoiceFile(null);
      setLoadingPhotos([]);
      setNotice(isFr ? 'Camion marqué en route avec photos de chargement !' : 'Truck marked dispatched with depot loading photos!');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark dispatch.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStep2Offload(rfq: ProcurementRfq) {
    if (!rfq.request?.delivery?.id) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await supplierSubmitOnSiteDeliveryProof({
        requestId: rfq.request_id,
        deliveryId: rfq.request.delivery.id,
        proofPhotos,
      });
      setProofPhotos([]);
      setNotice(
        isFr
          ? 'Preuve de livraison chantier enregistrée (Pool 1) — la fenêtre de vérification 24h a démarré.'
          : 'Site offload proof uploaded (Pool 1) — the 24-hour verification window has started.',
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit site proof.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F3F1] px-2.5 py-1 text-[11px] font-bold text-[#006B5E]">
          <Truck className="size-3.5" />
          {isFr ? 'Mode Chauffeur & Expédition (2 étapes)' : '2-Step Driver & Dispatch Mode'}
        </span>
        <h1 className="mt-1.5 text-2xl font-black tracking-tight text-[#122D2B]">
          {isFr ? 'Expéditions & Livraisons' : 'Dispatch & Site Delivery'}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold text-[#122D2B]">
          <span className="rounded-full bg-[#E6F3F1] px-2.5 py-1 text-[#006B5E]">
            1. {isFr ? 'Facture + Photo dépôt' : 'Invoice + Loading Photo'}
          </span>
          <span>→</span>
          <span className="rounded-full bg-[#FEF5E4] px-2.5 py-1 text-[#9A5B00]">
            2. {isFr ? 'Photo chantier (24h)' : 'Site Offload Photo (24h)'}
          </span>
        </div>
      </div>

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
        <div className="flex justify-center py-14 text-[#6F7F7D]"><Loader2 className="size-6 animate-spin" /></div>
      ) : wonRfqs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E5E1] bg-white p-10 text-center text-xs text-[#6F7F7D]">
          {isFr ? 'Aucune commande financée à expédier pour le moment.' : 'No funded orders waiting for dispatch right now.'}
        </div>
      ) : (
        <div className="space-y-4">
          {wonRfqs.map(rfq => {
            const req = rfq.request;
            const delivery = req?.delivery;
            const meta = req ? PROCUREMENT_STATUS_META[req.status] : null;
            const countdown = delivery?.verification_deadline_at
              ? formatCountdown(delivery.verification_deadline_at)
              : null;

            return (
              <article key={rfq.id} className="rounded-2xl border border-[#E2E5E1] bg-white p-4 sm:p-5 space-y-3">
                {req?.status && <OrderProgressStrip status={req.status} isFr={isFr} />}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mono text-xs font-black text-[#122D2B]">{req?.request_number}</span>
                      {meta && (
                        <span className="rounded-full bg-[#E6F3F1] px-2.5 py-0.5 text-[10.5px] font-bold text-[#006B5E]">
                          {isFr ? meta.labelFr : meta.label}
                        </span>
                      )}
                      {countdown && req?.status === 'delivered_verifying' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF5E4] px-2.5 py-0.5 text-[10.5px] font-bold text-[#9A5B00]">
                          <Clock className="size-3" />
                          24h: {countdown.label}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1 text-sm font-black text-[#122D2B]">
                      {req?.city} · {req?.delivery_address}
                    </h2>
                    {req?.site_contact_name && (
                      <p className="text-xs text-[#6F7F7D]">
                        {isFr ? 'Contact chantier :' : 'Site contact:'} <strong>{req.site_contact_name}</strong> ({req.site_contact_phone || '—'})
                      </p>
                    )}
                  </div>
                </div>

                {/* Locked Items to Load (No pricing clutter) */}
                <div className="divide-y divide-[#E2E5E1] rounded-xl border border-[#E2E5E1] bg-[#F6F7F4]">
                  {(rfq.bid?.items ?? []).map(li => (
                    <div key={li.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div>
                        <strong className="text-[#122D2B]">{li.item_name}</strong>
                        <span className="ml-1.5 text-[#006B5E]">{li.brand_name} · {li.grade_spec}</span>
                      </div>
                      <span className="mono shrink-0 font-black text-[#122D2B]">{li.quantity} {li.unit}</span>
                    </div>
                  ))}
                </div>

                {req?.status === 'paid_100' && (
                  <div className="rounded-xl border border-[#F5D79E] bg-[#FEF5E4] p-3 text-xs font-bold text-[#9A5B00]">
                    {isFr
                      ? 'Financement confirmé — en attente de confirmation de l’acompte 50 % avant chargement.'
                      : 'Funding confirmed — waiting for 50% upfront settlement before loading truck.'}
                  </div>
                )}

                {req?.status === 'upfront_50_paid' && delivery && (
                  <div className="rounded-xl border border-[#B9DDD7] bg-[#E6F3F1]/45 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#006B5E]">
                        {isFr ? 'Étape 1 : Charger le camion & uploader la facture vendeur' : 'Step 1: Load Truck & Upload Seller Invoice'}
                      </span>
                      {activeId !== rfq.id && (
                        <button
                          type="button"
                          onClick={() => setActiveId(rfq.id)}
                          className="min-h-[42px] rounded-xl bg-[#122D2B] px-4 text-xs font-extrabold text-white"
                        >
                          {isFr ? 'Démarrer le chargement →' : 'Start Loading & Dispatch →'}
                        </button>
                      )}
                    </div>

                    {activeId === rfq.id && (
                      <form onSubmit={e => void handleStep1Dispatch(e, rfq)} className="space-y-2.5">
                        <div className="grid gap-2 sm:grid-cols-3">
                          <input
                            required
                            value={driverName}
                            onChange={e => setDriverName(e.target.value)}
                            placeholder={isFr ? 'Nom du chauffeur *' : 'Driver name *'}
                            className="min-h-[44px] rounded-xl border border-[#E2E5E1] bg-white px-3 text-sm"
                          />
                          <input
                            value={driverPhone}
                            onChange={e => setDriverPhone(e.target.value)}
                            placeholder="+237 6XX XXX XXX"
                            className="min-h-[44px] rounded-xl border border-[#E2E5E1] bg-white px-3 text-sm"
                          />
                          <input
                            required
                            value={truckPlate}
                            onChange={e => setTruckPlate(e.target.value)}
                            placeholder={isFr ? 'Immatriculation * (ex. LT 482 AA)' : 'Truck plate * (e.g. LT 482 AA)'}
                            className="min-h-[44px] rounded-xl border border-[#E2E5E1] bg-white px-3 text-sm"
                          />
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            value={invoiceNumber}
                            onChange={e => setInvoiceNumber(e.target.value)}
                            placeholder={isFr ? 'N° Facture Vendeur (ex. AMB-2026-412)' : 'Seller Invoice # (e.g. AMB-2026-412)'}
                            className="min-h-[44px] rounded-xl border border-[#E2E5E1] bg-white px-3 text-sm"
                          />
                          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#B9DDD7] bg-white px-3 text-xs font-bold text-[#122D2B]">
                            <FileText className="size-4 text-[#006B5E]" />
                            <span className="truncate">{invoiceFile ? invoiceFile.name : (isFr ? 'Facture commerciale (PDF/Photo)' : 'Commercial Invoice (PDF/Photo)')}</span>
                            <input type="file" accept=".pdf,image/*" className="hidden" onChange={e => setInvoiceFile(e.target.files?.[0] ?? null)} />
                          </label>
                        </div>

                        <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#006B5E] bg-white px-3 text-xs font-extrabold text-[#122D2B]">
                          <Camera className="size-4 text-[#006B5E]" />
                          <span>
                            {loadingPhotos.length > 0
                              ? (isFr ? `${loadingPhotos.length} photo(s) de chargement prête(s)` : `${loadingPhotos.length} depot loading photo(s) ready`)
                              : (isFr ? 'Prendre les photos de chargement (marques visibles)' : 'Snap Depot Loading Photos (Brands Visible)')}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            multiple
                            className="hidden"
                            onChange={e => setLoadingPhotos(Array.from(e.target.files ?? []))}
                          />
                        </label>

                        <button
                          type="submit"
                          disabled={busy}
                          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#006B5E] text-sm font-extrabold text-white"
                        >
                          {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                          {isFr ? 'Confirmer le départ camion' : 'Confirm Truck Dispatched'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {req?.status === 'dispatched' && delivery && (
                  <div className="rounded-xl border border-[#B9DDD7] bg-[#F6F7F4] p-4 space-y-3">
                    <div className="text-xs font-extrabold text-[#122D2B]">
                      {isFr
                        ? `Étape 2 : Arrivé sur chantier (${delivery.driver_name} · ${delivery.truck_plate}) — Prenez les photos de déchargement :`
                        : `Step 2: Arrived on site (${delivery.driver_name} · ${delivery.truck_plate}) — Snap offload proof:`}
                    </div>
                    <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#006B5E] bg-white px-3 text-xs font-extrabold text-[#122D2B]">
                      <Camera className="size-4 text-[#006B5E]" />
                      <span>
                        {proofPhotos.length > 0
                          ? (isFr ? `${proofPhotos.length} photo(s) de livraison prête(s)` : `${proofPhotos.length} site offload photo(s) ready`)
                          : (isFr ? 'Prendre les photos de livraison chantier' : 'Snap On-Site Offload Photos *')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        multiple
                        className="hidden"
                        onChange={e => setProofPhotos(Array.from(e.target.files ?? []))}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || proofPhotos.length === 0}
                      onClick={() => void handleStep2Offload(rfq)}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#006B5E] text-sm font-extrabold text-white disabled:opacity-45"
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                      {isFr ? 'Soumettre Preuve Livraison (Démarre 24h)' : 'Submit Pool 1 Delivery Proof (Starts 24h Clock)'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
