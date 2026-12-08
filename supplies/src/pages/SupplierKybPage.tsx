import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  SUPPLIER_CATEGORIES,
  submitSupplierKyb,
  updateSupplierProfile,
  uploadSupplierAsset,
  type SupplierCategory,
} from '@/lib/suppliers';

const STEPS = [
  { n: 1, title: 'Legal Registration (RCCM & NIU)' },
  { n: 2, title: 'Physical Depot & Yard Photos' },
  { n: 3, title: 'Bank / MoMo Name-Match' },
  { n: 4, title: 'Delivery Fleet & Submit' },
] as const;

export default function SupplierKybPage() {
  const { mySupplier, refreshAccount } = useAuth();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [category, setCategory] = useState<SupplierCategory>('cement');
  const [description, setDescription] = useState('');
  const [rccmNumber, setRccmNumber] = useState('');
  const [niuNumber, setNiuNumber] = useState('');
  const [rccmDocUrl, setRccmDocUrl] = useState<string | null>(null);
  const [niuDocUrl, setNiuDocUrl] = useState<string | null>(null);
  const [directorIdUrl, setDirectorIdUrl] = useState<string | null>(null);

  const [city, setCity] = useState('Douala');
  const [depotAddress, setDepotAddress] = useState('');
  const [yardPhotos, setYardPhotos] = useState<string[]>([]);

  const [bankName, setBankName] = useState('');
  const [bankHolder, setBankHolder] = useState('');
  const [bankRib, setBankRib] = useState('');
  const [bankSwift, setBankSwift] = useState('');
  const [momoProvider, setMomoProvider] = useState<'mtn_momo' | 'orange_money' | 'both' | ''>('');
  const [momoCode, setMomoCode] = useState('');
  const [momoPhone, setMomoPhone] = useState('');

  const [zonesText, setZonesText] = useState('Douala');
  const [deliveryFeeXaf, setDeliveryFeeXaf] = useState('0');
  const [freeThresholdXaf, setFreeThresholdXaf] = useState('');
  const [fleetSummary, setFleetSummary] = useState('');
  const [leadTimeLabel, setLeadTimeLabel] = useState('Same-day / 24h');
  const [contactPhone, setContactPhone] = useState('');

  useEffect(() => {
    if (!mySupplier) return;
    setLegalName(mySupplier.legal_name ?? '');
    setTradeName(mySupplier.trade_name ?? '');
    setCategory(mySupplier.primary_category ?? 'cement');
    setDescription(mySupplier.description ?? '');
    setRccmNumber(mySupplier.rccm_number ?? '');
    setNiuNumber(mySupplier.niu_number ?? '');
    setRccmDocUrl(mySupplier.rccm_doc_url);
    setNiuDocUrl(mySupplier.niu_doc_url);
    setDirectorIdUrl(mySupplier.director_id_url);
    setCity(mySupplier.city ?? 'Douala');
    setDepotAddress(mySupplier.depot_address ?? '');
    setYardPhotos(mySupplier.yard_photo_urls ?? []);
    setBankName(mySupplier.bank_name ?? '');
    setBankHolder(mySupplier.bank_account_holder ?? mySupplier.legal_name ?? '');
    setBankRib(mySupplier.bank_rib_iban ?? '');
    setBankSwift(mySupplier.bank_swift ?? '');
    setMomoProvider(mySupplier.momo_provider ?? '');
    setMomoCode(mySupplier.momo_merchant_code ?? '');
    setMomoPhone(mySupplier.momo_phone ?? '');
    setZonesText((mySupplier.delivery_zones ?? ['Douala']).join(', '));
    setDeliveryFeeXaf(String(mySupplier.delivery_fee_xaf ?? 0));
    setFreeThresholdXaf(mySupplier.free_delivery_threshold_xaf ? String(mySupplier.free_delivery_threshold_xaf) : '');
    setFleetSummary(mySupplier.fleet_summary ?? '');
    setLeadTimeLabel(mySupplier.lead_time_label ?? 'Same-day / 24h');
    setContactPhone(mySupplier.contact_phone ?? '');
  }, [mySupplier]);

  async function handleUpload(files: FileList | null, target: 'rccm' | 'niu' | 'director' | 'yard') {
    if (!files?.length || !mySupplier?.id) return;
    setUploading(true);
    setFeedback(null);
    try {
      const urls = await Promise.all(Array.from(files).map(f => uploadSupplierAsset(`kyb/${mySupplier.id}/${target}`, f)));
      if (target === 'rccm') setRccmDocUrl(urls[0] ?? null);
      else if (target === 'niu') setNiuDocUrl(urls[0] ?? null);
      else if (target === 'director') setDirectorIdUrl(urls[0] ?? null);
      else setYardPhotos(prev => [...prev, ...urls]);
      setFeedback('Uploaded cleanly.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function save(submitForReview = false) {
    if (!mySupplier?.id) return;
    setSaving(true);
    setFeedback(null);
    try {
      const zones = zonesText.split(',').map(z => z.trim()).filter(Boolean);
      await updateSupplierProfile(mySupplier.id, {
        legal_name: legalName.trim() || mySupplier.legal_name,
        trade_name: tradeName.trim() || null,
        primary_category: category,
        description: description.trim() || null,
        rccm_number: rccmNumber.trim() || null,
        niu_number: niuNumber.trim() || null,
        rccm_doc_url: rccmDocUrl,
        niu_doc_url: niuDocUrl,
        director_id_url: directorIdUrl,
        city: city.trim() || 'Douala',
        depot_address: depotAddress.trim() || null,
        yard_photo_urls: yardPhotos,
        bank_name: bankName.trim() || null,
        bank_account_holder: bankHolder.trim() || null,
        bank_rib_iban: bankRib.trim() || null,
        bank_swift: bankSwift.trim() || null,
        momo_provider: momoProvider || null,
        momo_merchant_code: momoCode.trim() || null,
        momo_phone: momoPhone.trim() || null,
        delivery_zones: zones.length ? zones : [city.trim() || 'Douala'],
        delivery_fee_xaf: Math.max(0, Number(deliveryFeeXaf) || 0),
        free_delivery_threshold_xaf: freeThresholdXaf ? Math.max(0, Number(freeThresholdXaf) || 0) : null,
        fleet_summary: fleetSummary.trim() || null,
        lead_time_label: leadTimeLabel.trim() || 'Same-day / 24h',
        contact_phone: contactPhone.trim() || null,
      });

      if (submitForReview) {
        await submitSupplierKyb(mySupplier.id);
        setFeedback('KYB dossier submitted! Groundwork Admins will verify and publish your storefront live.');
      } else {
        setFeedback('Saved progress.');
        setStep(s => Math.min(4, s + 1));
      }
      await refreshAccount();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  if (!mySupplier) {
    return <div className="rounded-[14px] border border-[#E2E5E1] bg-white p-8 text-center text-xs text-[#6F7F7D]">Sign in with a supplier account to complete KYB verification.</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.65px] text-[#006B5E]">Trust &amp; Governance Layer · Anti-Fraud KYB</div>
          <h1 className="mt-0.5 text-[23px] font-extrabold tracking-[-0.5px] text-[#122D2B]">4-Step Supplier KYB Onboarding</h1>
          <p className="mt-1 text-[12.5px] text-[#4A5A58]">Every supplier passes identity, depot yard, corporate bank-match, and fleet verification before appearing on the marketplace.</p>
        </div>
        <span className="rounded-full bg-[#122D2B] px-3 py-1 text-[10.5px] font-bold uppercase text-white">
          Status: {mySupplier.kyb_status.replace('_', ' ')}
        </span>
      </div>

      {/* 4-Step Pills */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STEPS.map(s => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n)}
            className={`flex items-center gap-2 rounded-[11px] border p-3 text-left text-xs font-bold transition-colors ${
              step === s.n ? 'border-[#006B5E] bg-[#122D2B] text-white' : 'border-[#E2E5E1] bg-white text-[#4A5A58]'
            }`}
          >
            <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
              step === s.n ? 'bg-[#006B5E] text-white' : 'bg-[#E6F3F1] text-[#006B5E]'
            }`}>
              {s.n}
            </span>
            <span className="leading-tight">{s.title}</span>
          </button>
        ))}
      </div>

      {feedback && (
        <div role="status" className="rounded-[11px] border border-[#B9DDD7] bg-[#E6F3F1] px-4 py-3 text-xs font-bold text-[#122D2B]">
          {feedback}
        </div>
      )}

      <div className="space-y-4 rounded-[14px] border border-[#E2E5E1] bg-white p-5">
        {step === 1 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">1. Legal Registration (RCCM &amp; NIU Tax ID)</strong>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={legalName} onChange={e => setLegalName(e.target.value)} placeholder="Registered Legal Name (SARL/SA) *" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={tradeName} onChange={e => setTradeName(e.target.value)} placeholder="Storefront Display Name" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <select value={category} onChange={e => setCategory(e.target.value as SupplierCategory)} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm font-semibold">
                {SUPPLIER_CATEGORIES.map(c => <option key={c} value={c}>{c.replace('_', ' & ')}</option>)}
              </select>
              <input value={contactPhone} onChange={e => setContactPhone(e.target.value)} placeholder="Business WhatsApp Phone" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={rccmNumber} onChange={e => setRccmNumber(e.target.value)} placeholder="RCCM Number (e.g. RC/DLA/2023/B/4192)" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={niuNumber} onChange={e => setNiuNumber(e.target.value)} placeholder="NIU Tax ID (e.g. M042318944012A)" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Short 2–3 line storefront description" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2 text-sm sm:col-span-2" />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {([
                ['rccm', 'Upload RCCM (PDF/Photo)', rccmDocUrl],
                ['niu', 'Upload NIU Tax Card', niuDocUrl],
                ['director', 'Upload Director ID', directorIdUrl],
              ] as const).map(([key, label, url]) => (
                <label key={key} className={`cursor-pointer rounded-[11px] border-[1.5px] p-3 text-center text-xs font-bold ${
                  url ? 'border-solid border-[#006B5E] bg-[#DEF2EE] text-[#122D2B]' : 'border-dashed border-[#B9DDD7] bg-[#E6F3F1] text-[#122D2B]'
                }`}>
                  {url ? `✓ ${label.replace('Upload ', '')}` : label}
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={e => void handleUpload(e.target.files, key)} />
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">2. Physical Depot GPS &amp; Yard Photos</strong>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={city} onChange={e => setCity(e.target.value)} placeholder="Primary City (Douala / Yaoundé)" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={depotAddress} onChange={e => setDepotAddress(e.target.value)} placeholder="Warehouse / Yard Address" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </div>
            <label className="block cursor-pointer rounded-[11px] border-[1.5px] border-dashed border-[#B9DDD7] bg-[#E6F3F1] p-5 text-center text-xs font-bold text-[#122D2B]">
              {uploading ? 'Uploading & compressing…' : '📷 Capture or Upload 2–3 Warehouse / Yard Photos'}
              <input type="file" accept="image/*" multiple capture="environment" className="hidden" onChange={e => void handleUpload(e.target.files, 'yard')} />
            </label>
            {yardPhotos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {yardPhotos.map(u => <img key={u} src={u} alt="Depot yard" className="h-24 w-full rounded-lg border border-[#E2E5E1] object-cover" />)}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">3. Business Bank / MoMo Name Match</strong>
            <p className="text-xs text-[#4A5A58]">Beneficiary name must match your registered company name before appearing on buyer checkout.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="Bank Name (Afriland / BICEC / UBA)" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={bankHolder} onChange={e => setBankHolder(e.target.value)} placeholder="Account Beneficiary Name" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={bankRib} onChange={e => setBankRib(e.target.value)} placeholder="RIB / IBAN" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm sm:col-span-2" />
              <input value={bankSwift} onChange={e => setBankSwift(e.target.value)} placeholder="SWIFT Code (Optional)" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <select value={momoProvider} onChange={e => setMomoProvider(e.target.value as 'mtn_momo' | 'orange_money' | 'both' | '')} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm font-semibold">
                <option value="">Mobile Money: None</option>
                <option value="mtn_momo">MTN MoMo Merchant</option>
                <option value="orange_money">Orange Money Merchant</option>
                <option value="both">Both MTN &amp; Orange</option>
              </select>
              <input value={momoCode} onChange={e => setMomoCode(e.target.value)} placeholder="Merchant Code" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={momoPhone} onChange={e => setMomoPhone(e.target.value)} placeholder="Merchant Phone" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">4. Delivery Fleet &amp; SLA Commitment</strong>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={zonesText} onChange={e => setZonesText(e.target.value)} placeholder="Delivery Cities/Zones (comma-separated)" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm sm:col-span-2" />
              <input type="number" min={0} value={deliveryFeeXaf} onChange={e => setDeliveryFeeXaf(e.target.value)} placeholder="Standard Delivery Fee (XAF)" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input type="number" min={0} value={freeThresholdXaf} onChange={e => setFreeThresholdXaf(e.target.value)} placeholder="Free Delivery Order Threshold (XAF, optional)" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={leadTimeLabel} onChange={e => setLeadTimeLabel(e.target.value)} placeholder="Lead Time (Same-day flatbed / 24h)" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={fleetSummary} onChange={e => setFleetSummary(e.target.value)} placeholder="Fleet (e.g. 4× 20T Tipper & Flatbed Crane)" className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-between gap-2 border-t border-[#E2E5E1] pt-4">
          <button type="button" disabled={step === 1 || saving} onClick={() => setStep(s => Math.max(1, s - 1))} className="rounded-[9px] border border-[#E2E5E1] px-4 py-2 text-xs font-bold disabled:opacity-40">
            ← Previous
          </button>
          {step < 4 ? (
            <button type="button" disabled={saving || uploading} onClick={() => void save(false)} className="rounded-[9px] bg-[#006B5E] px-5 py-2 text-xs font-bold text-white hover:bg-[#00574D]">
              {saving ? 'Saving…' : 'Save & Continue →'}
            </button>
          ) : (
            <button type="button" disabled={saving || uploading} onClick={() => void save(true)} className="rounded-[9px] bg-[#122D2B] px-5 py-2 text-xs font-bold text-white hover:bg-[#1A3E3B]">
              {saving ? 'Submitting…' : 'Submit KYB Pack for Verification ✓'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
