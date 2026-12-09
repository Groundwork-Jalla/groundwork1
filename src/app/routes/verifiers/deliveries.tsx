import { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/lib/i18n';
import { evaluateDeliveryReleaseGate } from '@/lib/procurement/economics';
import {
  fetchVerifierDeliveryQueue,
  submitVerifierDeliveryCheck,
  type VerifierDeliveryQueueItem,
  type VerifierLineCheck,
} from '@/lib/supabase/procurement';
import { cn } from '@/lib/utils';
import { OrderProgressStrip } from '@/components/procurement/OrderProgressStrip';

// =========================================================
// Verifier Pool 2 — Mobile Delivery Inspection Queue
// Strict Isolation: Verifiers see ONLY locked specs, ordered counts,
// site location, and depot loading photos — ZERO pricing or margins.
// =========================================================

export default function VerifierDeliveriesPage() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const fr = lang === 'fr';

  const [loading, setLoading] = useState(true);
  const [queue, setQueue] = useState<VerifierDeliveryQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [lineChecks, setLineChecks] = useState<VerifierLineCheck[]>([]);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function reload() {
    setLoading(true);
    try {
      const items = await fetchVerifierDeliveryQueue();
      setQueue(items);
      const first = items.find(i => i.delivery.id === activeId) ?? items[0] ?? null;
      if (first) {
        selectDelivery(first);
      }
    } finally {
      setLoading(false);
    }
  }

  function selectDelivery(item: VerifierDeliveryQueueItem) {
    setActiveId(item.delivery.id);
    setPhotos([]);
    setNotes('');
    setStatusMessage(null);
    setLineChecks(
      item.lockedItems.map(li => ({
        item_name: li.item_name,
        expected_brand: li.brand_name,
        expected_grade: li.grade_spec,
        ordered_qty: li.quantity,
        delivered_qty: li.quantity,
        brand_ok: true,
        grade_ok: true,
        unit: li.unit,
      })),
    );
  }

  useEffect(() => {
    void reload();
  }, []);

  const active = queue.find(q => q.delivery.id === activeId) ?? queue[0] ?? null;

  async function handleSubmitCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !user?.id) return;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      await submitVerifierDeliveryCheck({
        deliveryId: active.delivery.id,
        requestId: active.delivery.request_id,
        verifierUserId: user.id,
        lineChecks,
        notes,
        photoFiles: photos,
      });
      setStatusMessage(
        fr
          ? 'Rapport de vérification sur site (Contrôle 2) enregistré avec succès.'
          : 'Pool 2 on-site delivery verification recorded successfully.',
      );
      await reload();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to save inspection.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-3 py-1 text-xs font-bold text-brand-green dark:bg-emerald-950/60 dark:text-emerald-300">
            <PackageCheck className="size-3.5" />
            {fr ? 'Contrôle 2 · Vérification Livraison Matériaux' : 'Pool 2 · On-Site Material Delivery Check'}
          </span>
          <h1 className="mt-2 text-2xl font-bold text-brand-near-black dark:text-white">
            {fr ? 'Livraisons à vérifier (24h)' : 'Verify Deliveries (24h)'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold text-brand-mid-grey">
            <span className="rounded-full bg-brand-off-white px-2.5 py-1 text-brand-near-black dark:bg-white/10 dark:text-white">
              1. {fr ? 'Marque' : 'Brand'}
            </span>
            <span>→</span>
            <span className="rounded-full bg-brand-off-white px-2.5 py-1 text-brand-near-black dark:bg-white/10 dark:text-white">
              2. {fr ? 'Grade' : 'Grade'}
            </span>
            <span>→</span>
            <span className="rounded-full bg-brand-off-white px-2.5 py-1 text-brand-near-black dark:bg-white/10 dark:text-white">
              3. {fr ? 'Quantité' : 'Count'}
            </span>
            <span>→</span>
            <span className="rounded-full bg-brand-off-white px-2.5 py-1 text-brand-near-black dark:bg-white/10 dark:text-white">
              4. {fr ? 'Photo' : 'Photo'}
            </span>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-brand-green" />
        </div>
      ) : queue.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-brand-border-grey bg-white p-10 text-center dark:border-white/10 dark:bg-[#1a1a1a]">
          <Truck className="mx-auto size-9 text-brand-mid-grey/60" />
          <p className="mt-3 text-base font-semibold text-brand-near-black dark:text-white">
            {fr ? 'Aucune livraison matériaux assignée pour le moment.' : 'No material deliveries awaiting inspection.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Delivery Queue List */}
          <div className="space-y-2.5 lg:col-span-4">
            {queue.map(item => {
              const gate = evaluateDeliveryReleaseGate({
                supplierVerifiedAt: item.delivery.supplier_verified_at,
                gwVerifiedAt: item.delivery.gw_verified_at,
                gwSpecMatch: item.delivery.gw_spec_match,
                gwQtyMatch: item.delivery.gw_qty_match,
                clientConfirmedAt: item.delivery.client_confirmed_at,
                clientDisputeReason: item.delivery.client_dispute_reason,
                verificationDeadlineAt: item.delivery.verification_deadline_at,
              });
              const isSelected = active?.delivery.id === item.delivery.id;
              return (
                <button
                  key={item.delivery.id}
                  type="button"
                  onClick={() => selectDelivery(item)}
                  className={cn(
                    'w-full rounded-2xl border p-4 text-left transition-colors',
                    isSelected
                      ? 'border-brand-green bg-brand-green/[0.05]'
                      : 'border-brand-border-grey bg-white dark:border-white/10 dark:bg-[#1a1a1a]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-brand-green dark:text-emerald-300">
                      {item.requestNumber}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                      <Clock className="size-3" />
                      {item.delivery.gw_verified_at ? 'Checked' : `${gate.hoursRemaining}h left`}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-brand-near-black dark:text-white">
                    {item.sellerOfRecordName}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-brand-mid-grey">
                    <MapPin className="size-3.5 shrink-0" />
                    <span className="truncate">
                      {item.city} — {item.deliveryAddress}
                    </span>
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Inspection Form */}
          {active && (
            <form
              onSubmit={handleSubmitCheck}
              className="space-y-5 rounded-2xl border border-brand-border-grey bg-white p-5 lg:col-span-8 dark:border-white/10 dark:bg-[#1a1a1a]"
            >
              <OrderProgressStrip
                status={
                  active.delivery.status === 'disputed'
                    ? 'disputed'
                    : active.delivery.status === 'dispatched'
                      ? 'dispatched'
                      : active.delivery.status === 'verified_aligned'
                        ? 'verified_ready_payout'
                        : 'delivered_verifying'
                }
                role="verifier"
                fr={fr}
              />
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-brand-border-grey pb-4 dark:border-white/10">
                <div>
                  <span className="font-mono text-xs font-bold text-brand-green">{active.requestNumber}</span>
                  <h2 className="text-lg font-bold text-brand-near-black dark:text-white">
                    {active.sellerOfRecordName}
                  </h2>
                  <p className="text-xs text-brand-mid-grey">
                    {active.city} · {active.deliveryAddress}
                    {active.siteContactName ? ` · Site contact: ${active.siteContactName}` : ''}
                    {active.siteContactPhone ? ` (${active.siteContactPhone})` : ''}
                  </p>
                </div>
                {active.delivery.truck_plate && (
                  <span className="rounded-xl bg-brand-off-white px-3 py-1.5 font-mono text-xs font-bold dark:bg-white/10">
                    {active.delivery.truck_plate}
                  </span>
                )}
              </div>

              {/* Side-by-Side Depot Loading Photos (Reference) */}
              {active.delivery.depot_loading_photos.length > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
                    {fr ? 'Photos de chargement au dépôt (référence)' : 'Depot Loading Reference Photos'}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {active.delivery.depot_loading_photos.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="overflow-hidden rounded-xl border border-brand-border-grey"
                      >
                        <img
                          src={url}
                          alt={`Depot loading ${idx + 1}`}
                          className="h-28 w-full object-cover"
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Per-Line Tap-to-Verify Checklist */}
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-brand-mid-grey">
                  {fr ? 'Contrôle ligne par ligne (Marque, Dosage & Quantité)' : 'Per-Line Brand, Grade & Count Checklist'}
                </p>
                <div className="mt-2.5 space-y-3">
                  {lineChecks.map((line, idx) => {
                    const qtyOk = line.delivered_qty >= line.ordered_qty;
                    const gradeOk = line.grade_ok !== false;
                    return (
                      <div
                        key={idx}
                        className={cn(
                          'rounded-xl border p-4 space-y-3 transition-colors',
                          line.brand_ok && gradeOk && qtyOk
                            ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/40 dark:bg-emerald-950/20'
                            : 'border-rose-300 bg-rose-50/50 dark:border-rose-800/50 dark:bg-rose-950/20',
                        )}
                      >
                        <div>
                          <p className="text-sm font-bold text-brand-near-black dark:text-white">
                            {line.item_name}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-2 text-xs font-medium text-brand-mid-grey">
                            <span className="rounded-md bg-white/80 px-2 py-0.5 dark:bg-white/10">
                              {fr ? 'Marque :' : 'Brand:'} <strong className="text-brand-near-black dark:text-white">{line.expected_brand}</strong>
                            </span>
                            <span className="rounded-md bg-white/80 px-2 py-0.5 dark:bg-white/10">
                              {fr ? 'Grade :' : 'Grade:'} <strong className="text-brand-near-black dark:text-white">{line.expected_grade}</strong>
                            </span>
                          </div>
                        </div>

                        {/* Individual Verification Points: 1. Brand, 2. Grade */}
                        <div className="grid gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() =>
                              setLineChecks(prev =>
                                prev.map((l, i) => (i === idx ? { ...l, brand_ok: !l.brand_ok } : l)),
                              )
                            }
                            className={cn(
                              'inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold',
                              line.brand_ok
                                ? 'bg-brand-green text-white'
                                : 'bg-rose-600 text-white',
                            )}
                          >
                            {line.brand_ok ? (
                              <>
                                <CheckCircle2 className="size-4" />
                                {fr ? '1. Marque conforme' : '1. Brand Match'}
                              </>
                            ) : (
                              <>
                                <XCircle className="size-4" />
                                {fr ? '1. Mauvaise marque' : '1. Wrong Brand'}
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setLineChecks(prev =>
                                prev.map((l, i) => (i === idx ? { ...l, grade_ok: l.grade_ok === false } : l)),
                              )
                            }
                            className={cn(
                              'inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold',
                              gradeOk
                                ? 'bg-brand-green text-white'
                                : 'bg-rose-600 text-white',
                            )}
                          >
                            {gradeOk ? (
                              <>
                                <CheckCircle2 className="size-4" />
                                {fr ? '2. Grade conforme' : '2. Grade Match'}
                              </>
                            ) : (
                              <>
                                <XCircle className="size-4" />
                                {fr ? '2. Mauvais grade' : '2. Wrong Grade'}
                              </>
                            )}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 border-t border-brand-border-grey/50 pt-2.5 dark:border-white/10">
                          <span className="text-xs font-semibold text-brand-mid-grey">
                            {fr ? '3. Commandé :' : '3. Ordered:'}{' '}
                            <strong className="font-mono text-brand-near-black dark:text-white">
                              {line.ordered_qty} {line.unit}
                            </strong>
                          </span>
                          <label className="flex items-center gap-2 text-xs font-semibold">
                            <span>{fr ? 'Compté :' : 'Counted:'}</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={line.delivered_qty}
                              onChange={e =>
                                setLineChecks(prev =>
                                  prev.map((l, i) =>
                                    i === idx
                                      ? { ...l, delivered_qty: Math.max(0, Number(e.target.value) || 0) }
                                      : l,
                                  ),
                                )
                              }
                              className="min-h-[42px] w-24 rounded-xl border border-brand-border-grey bg-white px-2.5 font-mono text-base font-bold dark:border-white/15 dark:bg-[#141414]"
                            />
                            <span>{line.unit}</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Mobile Camera Capture (Auto-Compressed) */}
              <div>
                <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand-green/40 bg-brand-green/[0.03] px-4 py-3 text-sm font-bold text-brand-green hover:bg-brand-green/10 dark:text-emerald-300">
                  <Camera className="size-5" />
                  <span>
                    {photos.length > 0
                      ? `${photos.length} ${fr ? 'photo(s) prête(s) à envoyer' : 'site photo(s) ready'}`
                      : fr
                        ? 'Prendre des photos de vérification sur site'
                        : 'Capture On-Site Verification Photos'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    className="hidden"
                    onChange={e => setPhotos(Array.from(e.target.files ?? []))}
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Observations terrain (optionnel)' : 'Field Observation Notes (optional)'}
                </span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder={fr ? 'ex. Sacs secs, stockés sous bâche...' : 'e.g. Dry bags stacked under cover, invoice signed...'}
                  className="mt-1.5 w-full rounded-xl border border-brand-border-grey bg-transparent p-3 text-base dark:border-white/15"
                />
              </label>

              {statusMessage && (
                <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {statusMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-green px-6 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                {fr ? 'Soumettre la vérification Contrôle 2' : 'Submit Pool 2 Verification Finding'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
