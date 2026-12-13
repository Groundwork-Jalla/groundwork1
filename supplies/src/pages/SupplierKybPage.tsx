import { useEffect, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { categoryLabel, kybStatusLabel, useI18n } from '@/i18n';
import {
  SUPPLIER_CATEGORIES,
  submitSupplierKyb,
  updateSupplierProfile,
  uploadSupplierAsset,
  type SupplierCategory,
} from '@/lib/suppliers';

const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB safety limit for mobile yard videos

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm|m4v|3gp)(\?.*)?$/i.test(url);
}

const STEPS = [
  { n: 1, en: 'Legal Registration (RCCM & NIU)', fr: 'Légal (RCCM & NIU)' },
  { n: 2, en: 'Depot GPS & Yard Media', fr: 'GPS Dépôt & Médias' },
  { n: 3, en: 'Bank / MoMo Name-Match', fr: 'RIB Banque / Nom légal' },
  { n: 4, en: 'Delivery Fleet & Submit', fr: 'Flotte & Validation' },
] as const;

export default function SupplierKybPage() {
  const { mySupplier, refreshAccount } = useAuth();
  const { isFr } = useI18n();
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
  const [depotGpsLat, setDepotGpsLat] = useState<number | null>(null);
  const [depotGpsLng, setDepotGpsLng] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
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
    setDepotGpsLat(mySupplier.depot_gps_lat ?? null);
    setDepotGpsLng(mySupplier.depot_gps_lng ?? null);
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

  function handlePinDepotGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFeedback(
        isFr
          ? 'La géolocalisation n’est pas disponible sur cet appareil.'
          : 'GPS location is not available on this device.',
      );
      return;
    }
    setLocating(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setDepotGpsLat(lat);
        setDepotGpsLng(lng);
        setLocating(false);
        setFeedback(
          isFr
            ? `Position GPS du dépôt enregistrée (${lat}, ${lng}). Cliquez sur Enregistrer & Continuer.`
            : `Depot GPS pinned (${lat}, ${lng}). Click Save & Continue to store it.`,
        );
      },
      err => {
        setLocating(false);
        setFeedback(
          isFr
            ? `Impossible d’obtenir le GPS (${err.message}). Vérifiez l’autorisation de localisation.`
            : `Could not capture GPS (${err.message}). Please allow location access and retry.`,
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }

  async function handleUpload(files: FileList | null, target: 'rccm' | 'niu' | 'director' | 'yard') {
    if (!files?.length || !mySupplier?.id) return;
    const selected = Array.from(files);
    const oversized = selected.find(f => f.size > MAX_MEDIA_BYTES);
    if (oversized) {
      setFeedback(
        isFr
          ? `Le fichier « ${oversized.name} » dépasse 25 Mo. Choisissez une photo ou une courte vidéo (≤ 25 Mo).`
          : `"${oversized.name}" exceeds 25 MB. Please upload a photo or short clip (25 MB max).`,
      );
      return;
    }
    setUploading(true);
    setFeedback(null);
    try {
      const urls = await Promise.all(selected.map(f => uploadSupplierAsset(`kyb/${mySupplier.id}/${target}`, f)));
      if (target === 'rccm') setRccmDocUrl(urls[0] ?? null);
      else if (target === 'niu') setNiuDocUrl(urls[0] ?? null);
      else if (target === 'director') setDirectorIdUrl(urls[0] ?? null);
      else setYardPhotos(prev => [...prev, ...urls]);
      setFeedback(isFr ? 'Fichier(s) téléversé(s) avec succès.' : 'Uploaded cleanly.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec du téléversement' : 'Upload failed'));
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
        depot_gps_lat: depotGpsLat,
        depot_gps_lng: depotGpsLng,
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
        setFeedback(
          isFr
            ? 'Dossier KYB soumis ! Les administrateurs Groundwork vont vérifier et activer votre compte.'
            : 'KYB dossier submitted! Groundwork Admins will verify and publish your storefront live.',
        );
      } else {
        setFeedback(isFr ? 'Progression enregistrée.' : 'Saved progress.');
        setStep(s => Math.min(4, s + 1));
      }
      await refreshAccount();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec de l’enregistrement' : 'Save failed'));
    } finally {
      setSaving(false);
    }
  }

  if (!mySupplier) {
    return (
      <div className="rounded-[14px] border border-[#E2E5E1] bg-white p-8 text-center text-xs text-[#6F7F7D]">
        {isFr
          ? 'Connectez-vous avec un compte fournisseur pour compléter la vérification KYB.'
          : 'Sign in with a supplier account to complete KYB verification.'}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.65px] text-[#006B5E]">
            {isFr ? 'Onboarding Fournisseur · 4 Étapes' : 'Supplier Onboarding · 4 Steps'}
          </div>
          <h1 className="mt-0.5 text-[23px] font-extrabold tracking-[-0.5px] text-[#122D2B]">
            {isFr ? 'Vérifier votre dépôt' : 'Verify Your Depot'}
          </h1>
          <p className="mt-1 text-xs font-medium text-[#4A5A58]">
            {isFr
              ? 'Complétez les étapes 1–4 pour recevoir les appels d’offres financés.'
              : 'Complete steps 1–4 to start receiving funded RFQs.'}
          </p>
        </div>
        <span className="rounded-full bg-[#122D2B] px-3 py-1 text-[10.5px] font-bold uppercase text-white">
          {isFr ? 'Statut :' : 'Status:'} {kybStatusLabel(mySupplier.kyb_status, isFr)}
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
            <span className="leading-tight">{isFr ? s.fr : s.en}</span>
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
            <strong className="text-[14.5px] text-[#122D2B]">
              {isFr ? '1. Immatriculation Légale (RCCM & NIU)' : '1. Legal Registration (RCCM & NIU Tax ID)'}
            </strong>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={legalName} onChange={e => setLegalName(e.target.value)} placeholder={isFr ? 'Raison sociale légale (SARL/SA) *' : 'Registered Legal Name (SARL/SA) *'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={tradeName} onChange={e => setTradeName(e.target.value)} placeholder={isFr ? 'Nom commercial (enseigne)' : 'Storefront Display Name'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <select value={category} onChange={e => setCategory(e.target.value as SupplierCategory)} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm font-semibold">
                {SUPPLIER_CATEGORIES.map(c => <option key={c} value={c}>{categoryLabel(c, isFr)}</option>)}
              </select>
              <input value={contactPhone} onChange={e => setContactPhone(e.target.value)} placeholder={isFr ? 'Téléphone WhatsApp pro' : 'Business WhatsApp Phone'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={rccmNumber} onChange={e => setRccmNumber(e.target.value)} placeholder={isFr ? 'Numéro RCCM (ex. RC/DLA/2023/B/4192)' : 'RCCM Number (e.g. RC/DLA/2023/B/4192)'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={niuNumber} onChange={e => setNiuNumber(e.target.value)} placeholder={isFr ? 'Numéro NIU (ex. M042318944012A)' : 'NIU Tax ID (e.g. M042318944012A)'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder={isFr ? 'Courte description de votre dépôt (2–3 lignes)' : 'Short 2–3 line storefront description'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2 text-sm sm:col-span-2" />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {([
                ['rccm', isFr ? 'Téléverser RCCM (PDF/Photo)' : 'Upload RCCM (PDF/Photo)', isFr ? 'RCCM ajouté' : 'RCCM Ready', rccmDocUrl],
                ['niu', isFr ? 'Téléverser Carte NIU' : 'Upload NIU Tax Card', isFr ? 'NIU ajouté' : 'NIU Ready', niuDocUrl],
                ['director', isFr ? 'Téléverser CNI Gérant' : 'Upload Director ID', isFr ? 'CNI ajoutée' : 'Director ID Ready', directorIdUrl],
              ] as const).map(([key, label, doneLabel, url]) => (
                <label key={key} className={`cursor-pointer rounded-[11px] border-[1.5px] p-3 text-center text-xs font-bold ${
                  url ? 'border-solid border-[#006B5E] bg-[#DEF2EE] text-[#122D2B]' : 'border-dashed border-[#B9DDD7] bg-[#E6F3F1] text-[#122D2B]'
                }`}>
                  {url ? `✓ ${doneLabel}` : label}
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={e => void handleUpload(e.target.files, key)} />
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">
              {isFr ? '2. Adresse, GPS du dépôt & photos / vidéos du parc' : '2. Physical Depot GPS & Yard Photos / Videos'}
            </strong>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={city} onChange={e => setCity(e.target.value)} placeholder={isFr ? 'Ville principale (Douala / Yaoundé)' : 'Primary City (Douala / Yaoundé)'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={depotAddress} onChange={e => setDepotAddress(e.target.value)} placeholder={isFr ? 'Adresse de l’entrepôt / dépôt' : 'Warehouse / Yard Address'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[11px] border border-[#E2E5E1] bg-[#F6F7F4] p-3.5">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#122D2B]">
                  {isFr ? 'Position GPS du dépôt (vérification de proximité)' : 'Depot GPS Pin (Delivery Dispatch & Verification)'}
                </div>
                <p className="mt-0.5 text-[11.5px] text-[#4A5A58]">
                  {depotGpsLat !== null && depotGpsLng !== null
                    ? (isFr
                        ? `Coordonnées enregistrées : ${depotGpsLat}, ${depotGpsLng}`
                        : `Pinned coordinates: ${depotGpsLat}, ${depotGpsLng}`)
                    : (isFr
                        ? 'Enregistrez votre position GPS actuelle au dépôt pour accélérer la validation KYB.'
                        : 'Pin your current depot GPS coordinates to speed up KYB verification & routing.')}
                </p>
              </div>
              <button
                type="button"
                disabled={locating}
                onClick={handlePinDepotGps}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[10px] border border-[#006B5E] bg-white px-3.5 text-xs font-extrabold text-[#006B5E] hover:bg-[#E6F3F1] disabled:opacity-50"
              >
                {locating ? <Loader2 className="size-3.5 animate-spin" /> : <MapPin className="size-3.5" />}
                {locating
                  ? (isFr ? 'Localisation…' : 'Pinning GPS…')
                  : depotGpsLat !== null
                    ? (isFr ? 'Mettre à jour GPS' : 'Update Depot GPS')
                    : (isFr ? 'Épingler GPS du dépôt' : 'Pin Current Depot GPS')}
              </button>
            </div>

            <label className="block cursor-pointer rounded-[11px] border-[1.5px] border-dashed border-[#B9DDD7] bg-[#E6F3F1] p-5 text-center text-xs font-bold text-[#122D2B]">
              {uploading
                ? (isFr ? 'Téléversement en cours…' : 'Uploading media…')
                : (isFr ? '📷 Importer 2–3 photos ou une courte vidéo du dépôt (25 Mo max)' : '📷 Capture or Upload Warehouse Photos or Short Video Walk-Through (25 MB max)')}
              <input type="file" accept="image/*,video/*" multiple className="hidden" onChange={e => void handleUpload(e.target.files, 'yard')} />
            </label>
            {yardPhotos.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {yardPhotos.map(u =>
                  isVideoUrl(u) ? (
                    <video
                      key={u}
                      src={u}
                      controls
                      playsInline
                      preload="metadata"
                      className="h-28 w-full rounded-lg border border-[#E2E5E1] bg-black object-cover"
                    />
                  ) : (
                    <img key={u} src={u} alt={isFr ? 'Dépôt' : 'Depot yard'} className="h-28 w-full rounded-lg border border-[#E2E5E1] object-cover" />
                  ),
                )}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">
              {isFr ? '3. Compte bancaire entreprise (correspondance RCCM)' : '3. Business Bank / MoMo Name Match'}
            </strong>
            <p className="text-xs text-[#4A5A58]">
              {isFr
                ? 'Le titulaire du compte doit correspondre à la raison sociale RCCM avant activation.'
                : 'Beneficiary name must match your registered company name before appearing on buyer checkout.'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={bankName} onChange={e => setBankName(e.target.value)} placeholder={isFr ? 'Banque (Afriland / BICEC / UBA)' : 'Bank Name (Afriland / BICEC / UBA)'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={bankHolder} onChange={e => setBankHolder(e.target.value)} placeholder={isFr ? 'Nom du titulaire du compte' : 'Account Beneficiary Name'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={bankRib} onChange={e => setBankRib(e.target.value)} placeholder="RIB / IBAN" className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm sm:col-span-2" />
              <input value={bankSwift} onChange={e => setBankSwift(e.target.value)} placeholder={isFr ? 'Code SWIFT (optionnel)' : 'SWIFT Code (Optional)'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <select value={momoProvider} onChange={e => setMomoProvider(e.target.value as 'mtn_momo' | 'orange_money' | 'both' | '')} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm font-semibold">
                <option value="">{isFr ? 'Mobile Money : Aucun' : 'Mobile Money: None'}</option>
                <option value="mtn_momo">{isFr ? 'MTN MoMo Marchand' : 'MTN MoMo Merchant'}</option>
                <option value="orange_money">{isFr ? 'Orange Money Marchand' : 'Orange Money Merchant'}</option>
                <option value="both">{isFr ? 'MTN & Orange' : 'Both MTN & Orange'}</option>
              </select>
              <input value={momoCode} onChange={e => setMomoCode(e.target.value)} placeholder={isFr ? 'Code marchand' : 'Merchant Code'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={momoPhone} onChange={e => setMomoPhone(e.target.value)} placeholder={isFr ? 'Téléphone marchand' : 'Merchant Phone'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <strong className="text-[14.5px] text-[#122D2B]">
              {isFr ? '4. Flotte de livraison & délais' : '4. Delivery Fleet & SLA Commitment'}
            </strong>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={zonesText} onChange={e => setZonesText(e.target.value)} placeholder={isFr ? 'Zones livrées (séparées par des virgules)' : 'Delivery Cities/Zones (comma-separated)'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm sm:col-span-2" />
              <input type="number" min={0} value={deliveryFeeXaf} onChange={e => setDeliveryFeeXaf(e.target.value)} placeholder={isFr ? 'Frais de livraison standard (XAF)' : 'Standard Delivery Fee (XAF)'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input type="number" min={0} value={freeThresholdXaf} onChange={e => setFreeThresholdXaf(e.target.value)} placeholder={isFr ? 'Seuil livraison gratuite (XAF, optionnel)' : 'Free Delivery Order Threshold (XAF, optional)'} className="mono rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={leadTimeLabel} onChange={e => setLeadTimeLabel(e.target.value)} placeholder={isFr ? 'Délai (Même jour / 24h)' : 'Lead Time (Same-day flatbed / 24h)'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              <input value={fleetSummary} onChange={e => setFleetSummary(e.target.value)} placeholder={isFr ? 'Flotte (ex. 4× Benne 20T & Plateau grue)' : 'Fleet (e.g. 4× 20T Tipper & Flatbed Crane)'} className="rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-between gap-2 border-t border-[#E2E5E1] pt-4">
          <button type="button" disabled={step === 1 || saving} onClick={() => setStep(s => Math.max(1, s - 1))} className="rounded-[9px] border border-[#E2E5E1] px-4 py-2 text-xs font-bold disabled:opacity-40">
            {isFr ? '← Précédent' : '← Previous'}
          </button>
          {step < 4 ? (
            <button type="button" disabled={saving || uploading} onClick={() => void save(false)} className="rounded-[9px] bg-[#006B5E] px-5 py-2 text-xs font-bold text-white hover:bg-[#00574D]">
              {saving ? (isFr ? 'Enregistrement…' : 'Saving…') : (isFr ? 'Enregistrer & Continuer →' : 'Save & Continue →')}
            </button>
          ) : (
            <button type="button" disabled={saving || uploading} onClick={() => void save(true)} className="rounded-[9px] bg-[#122D2B] px-5 py-2 text-xs font-bold text-white hover:bg-[#1A3E3B]">
              {saving ? (isFr ? 'Envoi…' : 'Submitting…') : (isFr ? 'Soumettre le dossier KYB ✓' : 'Submit KYB Pack for Verification ✓')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
