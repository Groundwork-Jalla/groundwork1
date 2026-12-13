import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { CalendarPlus, Camera, CheckCircle2, Clock, FileText, Loader2, MessageCircle, MessageSquare, Phone, Truck } from 'lucide-react';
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

const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB cap for loading/offload videos

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function downloadDeliveryCalendarIcs(rfq: ProcurementRfq, isFr: boolean): void {
  const req = rfq.request;
  if (!req) return;
  // Parse YYYY-MM-DD target_delivery_date or default to tomorrow at 09:00 WAT (08:00 UTC)
  let start = new Date();
  if (req.target_delivery_date && /^\d{4}-\d{2}-\d{2}/.test(req.target_delivery_date)) {
    const [y, m, d] = req.target_delivery_date.slice(0, 10).split('-').map(Number);
    start = new Date(Date.UTC(y, m - 1, d, 8, 0, 0));
  } else {
    start.setUTCDate(start.getUTCDate() + 1);
    start.setUTCHours(8, 0, 0, 0);
  }
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const itemsSummary = (rfq.bid?.items ?? [])
    .map(li => `${li.item_name} (${li.quantity} ${li.unit})`)
    .join(', ');
  const summary = isFr
    ? `Livraison Groundwork ${req.request_number} — ${req.city}`
    : `Groundwork Delivery ${req.request_number} — ${req.city}`;
  const location = `${req.delivery_address}, ${req.city}`;
  const descriptionLines = [
    `${isFr ? 'Commande' : 'Order'}: ${req.request_number}`,
    req.site_contact_name
      ? `${isFr ? 'Contact chantier' : 'Site contact'}: ${req.site_contact_name} (${req.site_contact_phone || '—'})`
      : null,
    itemsSummary ? `${isFr ? 'Matériaux' : 'Materials'}: ${itemsSummary}` : null,
  ].filter(Boolean);

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Groundwork Supplies by Jalla//Dispatch Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:dispatch-${rfq.id}@supplies.tryjalla.com`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `groundwork-delivery-${req.request_number.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Dedicated 2-Step Driver & Dispatch Screen for Supplier-Only App.
 * Intentionally hides bank details and margin/pricing noise so depot dispatchers
 * and truck drivers can snap depot loading photos/videos and site offload proof in seconds.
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

  function handleSelectMedia(files: FileList | null, setter: (selected: File[]) => void) {
    const arr = Array.from(files ?? []);
    const oversized = arr.find(f => f.size > MAX_MEDIA_BYTES);
    if (oversized) {
      setError(
        isFr
          ? `Le fichier « ${oversized.name} » dépasse 25 Mo. Utilisez une photo ou une courte vidéo (≤ 25 Mo).`
          : `"${oversized.name}" exceeds 25 MB. Please select a photo or short video clip (25 MB max).`,
      );
      return;
    }
    setError(null);
    setter(arr);
  }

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
            1. {isFr ? 'Facture + Photo/Vidéo dépôt' : 'Invoice + Loading Photo/Video'}
          </span>
          <span>→</span>
          <span className="rounded-full bg-[#FEF5E4] px-2.5 py-1 text-[#9A5B00]">
            2. {isFr ? 'Photo/Vidéo chantier (24h)' : 'Site Offload Proof (24h)'}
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
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6F7F7D]">
                        <span>
                          {isFr ? 'Contact chantier :' : 'Site contact:'} <strong>{req.site_contact_name}</strong> ({req.site_contact_phone || '—'})
                        </span>
                        {req.site_contact_phone && (
                          <>
                            <a
                              href={`tel:${req.site_contact_phone.replace(/\s+/g, '')}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E5E1] bg-white px-2 py-0.5 text-[11px] font-bold text-[#122D2B] hover:border-[#006B5E]"
                            >
                              <Phone className="size-3 text-[#006B5E]" />
                              {isFr ? 'Appeler' : 'Call'}
                            </a>
                            <a
                              href={`https://wa.me/${req.site_contact_phone.replace(/[^\d]/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#E7F8EE] px-2 py-0.5 text-[11px] font-bold text-[#126B3A] hover:bg-[#D5F2E1]"
                            >
                              <MessageCircle className="size-3" />
                              WhatsApp
                            </a>
                          </>
                        )}
                      </div>
                    )}
                    {req?.target_delivery_date && (
                      <p className="mt-0.5 text-[11.5px] font-semibold text-[#006B5E]">
                        {isFr ? 'Date cible :' : 'Target delivery:'} {req.target_delivery_date}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/ops-chat?request=${rfq.request_id}`}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[#E2E5E1] bg-white px-3 text-[11.5px] font-extrabold text-[#122D2B] hover:border-[#006B5E]"
                    >
                      <MessageSquare className="size-3.5 text-[#006B5E]" />
                      {isFr ? 'Chat Ops' : 'Ops Chat'}
                    </Link>
                    <button
                      type="button"
                      onClick={() => downloadDeliveryCalendarIcs(rfq, isFr)}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[#B9DDD7] bg-[#E6F3F1]/65 px-3 text-[11.5px] font-extrabold text-[#006B5E] hover:bg-[#E6F3F1]"
                    >
                      <CalendarPlus className="size-3.5" />
                      {isFr ? 'Calendrier (.ics)' : 'Calendar (.ics)'}
                    </button>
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
                              ? (isFr ? `${loadingPhotos.length} photo(s)/vidéo(s) de chargement prête(s)` : `${loadingPhotos.length} loading photo(s)/video(s) ready`)
                              : (isFr ? 'Ajouter photos ou courte vidéo de chargement (marques visibles)' : 'Add Depot Loading Photos or Short Video (Brands Visible)')}
                          </span>
                          <input
                            type="file"
                            accept="image/*,video/*"
                            multiple
                            className="hidden"
                            onChange={e => handleSelectMedia(e.target.files, setLoadingPhotos)}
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
                          ? (isFr ? `${proofPhotos.length} photo(s)/vidéo(s) de livraison prête(s)` : `${proofPhotos.length} site offload photo(s)/video(s) ready`)
                          : (isFr ? 'Ajouter photos ou courte vidéo de livraison chantier *' : 'Add On-Site Offload Photos or Short Video *')}
                      </span>
                      <input
                        type="file"
                        accept="image/*,video/*"
                        multiple
                        className="hidden"
                        onChange={e => handleSelectMedia(e.target.files, setProofPhotos)}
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
