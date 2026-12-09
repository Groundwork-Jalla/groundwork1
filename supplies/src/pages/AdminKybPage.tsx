import { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, Loader2, Plus, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { categoryLabel, kybStatusLabel, useI18n } from '@/i18n';
import {
  adminReviewSupplierKyb,
  bulkImportSupplierProducts,
  createSupplierAdmin,
  fetchAllSuppliersAdmin,
  fetchSupplierProducts,
  formatXaf,
  parseCatalogSpreadsheet,
  SUPPLIER_CATEGORIES,
  type ParsedCatalogRow,
  type SupplierCategory,
  type SupplierProduct,
  type SupplierRecord,
} from '@/lib/suppliers';

export default function AdminKybPage() {
  const { isAdmin, isStaff } = useAuth();
  const { isFr } = useI18n();
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [selected, setSelected] = useState<SupplierRecord | null>(null);
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [legalName, setLegalName] = useState('');
  const [city, setCity] = useState('Douala');
  const [cat, setCat] = useState<SupplierCategory>('cement');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [importRows, setImportRows] = useState<ParsedCatalogRow[]>([]);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllSuppliersAdmin();
      setSuppliers(list);
      setSelected(prev => (prev ? list.find(s => s.id === prev.id) ?? list[0] ?? null : list[0] ?? null));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin || isStaff) void loadSuppliers();
    else setLoading(false);
  }, [isAdmin, isStaff, loadSuppliers]);

  useEffect(() => {
    if (!selected?.id) {
      setProducts([]);
      return;
    }
    setNotes(selected.kyb_notes ?? '');
    void fetchSupplierProducts(selected.id).then(setProducts).catch(() => setProducts([]));
  }, [selected?.id, selected?.kyb_notes]);

  if (!isAdmin && !isStaff) {
    return (
      <div className="rounded-[14px] border border-[#E2E5E1] bg-white p-10 text-center text-xs text-[#6F7F7D]">
        {isFr
          ? 'Accès Admin / Staff Groundwork requis pour examiner les dossiers KYB fournisseurs.'
          : 'Groundwork Admin / Staff access is required to review supplier KYB applications.'}
      </div>
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!legalName.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const created = await createSupplierAdmin({
        legal_name: legalName,
        city,
        primary_category: cat,
        contact_email: email,
        contact_phone: phone,
        kyb_status: 'pending_review',
      });
      setShowCreate(false);
      setLegalName('');
      setEmail('');
      setPhone('');
      setFeedback(
        isFr
          ? `${created.legal_name} créé. Importez son catalogue Excel/CSV ou approuvez le KYB ci-dessous.`
          : `Provisioned ${created.legal_name}. Import their Excel/CSV catalogue or approve KYB below.`,
      );
      await loadSuppliers();
      setSelected(created);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec de création' : 'Provision failed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(decision: 'approved' | 'rejected') {
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await adminReviewSupplierKyb(selected.id, decision, notes.trim() || undefined);
      setFeedback(
        decision === 'approved'
          ? (isFr ? `${updated.legal_name} approuvé et activé sur Groundwork !` : `${updated.legal_name} approved & published live to the Supplies Marketplace!`)
          : (isFr ? `Modifications demandées à ${updated.legal_name}.` : `Requested changes from ${updated.legal_name}.`),
      );
      await loadSuppliers();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec de validation' : 'Review failed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSheet(file: File | null) {
    if (!file) return;
    try {
      const parsed = parseCatalogSpreadsheet(await file.arrayBuffer());
      if (!parsed.length) {
        setFeedback(
          isFr
            ? 'Aucune ligne produit valide trouvée (vérifiez les colonnes Nom Produit et Prix).'
            : 'No valid product rows found (ensure Product Name and Price columns exist).',
        );
        return;
      }
      setImportRows(parsed);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Erreur de lecture du fichier' : 'Spreadsheet parse error'));
    }
  }

  async function confirmImport() {
    if (!selected?.id || !importRows.length) return;
    setBusy(true);
    try {
      const added = await bulkImportSupplierProducts(selected.id, importRows);
      setImportRows([]);
      setFeedback(
        isFr
          ? `${added.length} produit(s) importé(s) pour ${selected.legal_name} !`
          : `Imported ${added.length} products into ${selected.legal_name}'s storefront!`,
      );
      setProducts(await fetchSupplierProducts(selected.id));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec de l’import' : 'Import failed'));
    } finally {
      setBusy(false);
    }
  }

  const pendingCount = suppliers.filter(s => s.kyb_status === 'pending_review').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.65px] text-[#006B5E]">
            {isFr ? 'Gouvernance & Confiance · KYB Anti-Fraude' : 'Governance & Trust · Anti-Fraud KYB'}
          </div>
          <h1 className="mt-0.5 text-[23px] font-extrabold tracking-[-0.5px] text-[#122D2B]">
            {isFr ? 'File de Validation KYB Admin' : 'Admin KYB Review Queue'}
          </h1>
          <p className="mt-1 text-[12.5px] text-[#4A5A58]">
            {isFr
              ? 'Approuvez les fournisseurs vérifiés ou importez leur catalogue Excel/CSV en mode conciergerie.'
              : 'Approve verified suppliers to publish them live on the Marketplace, or concierge-import a partner’s Excel/CSV catalogue.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#FEF5E4] px-3 py-1 text-[11px] font-bold text-[#9A5B00]">
            {pendingCount} {isFr ? 'En attente' : 'Pending Approval'}
          </span>
          <button
            type="button"
            onClick={() => setShowCreate(v => !v)}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#006B5E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00574D]"
          >
            <Plus className="size-4" /> {isFr ? 'Créer Fournisseur' : 'Provision Supplier'}
          </button>
        </div>
      </div>

      {feedback && (
        <div role="status" className="rounded-[11px] border border-[#B9DDD7] bg-[#E6F3F1] px-4 py-3 text-xs font-bold text-[#122D2B]">
          {feedback}
        </div>
      )}

      {showCreate && (
        <form onSubmit={e => void handleCreate(e)} className="space-y-3 rounded-[14px] border border-[#006B5E] bg-[#E6F3F1] p-4">
          <strong className="text-sm text-[#122D2B]">
            {isFr ? 'Créer un fournisseur (Onboarding Conciergerie)' : 'Provision New Supplier (Concierge Onboarding)'}
          </strong>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <input required value={legalName} onChange={e => setLegalName(e.target.value)} placeholder={isFr ? 'Raison sociale légale *' : 'Legal Company Name *'} className="rounded-[9px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs lg:col-span-2" />
            <input value={city} onChange={e => setCity(e.target.value)} placeholder={isFr ? 'Ville (Douala)' : 'City (Douala)'} className="rounded-[9px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <select value={cat} onChange={e => setCat(e.target.value as SupplierCategory)} className="rounded-[9px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs font-semibold">
              {SUPPLIER_CATEGORIES.map(c => <option key={c} value={c}>{categoryLabel(c, isFr)}</option>)}
            </select>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder={isFr ? 'Téléphone WhatsApp' : 'WhatsApp Phone'} className="rounded-[9px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={isFr ? 'E-mail de contact' : 'Contact Email'} className="rounded-[9px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs sm:col-span-2" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="rounded-[8px] border border-[#E2E5E1] bg-white px-3 py-1.5 text-xs font-bold">
              {isFr ? 'Annuler' : 'Cancel'}
            </button>
            <button type="submit" disabled={busy} className="rounded-[8px] bg-[#122D2B] px-4 py-1.5 text-xs font-bold text-white">
              {isFr ? 'Créer le dossier' : 'Create Supplier Dossier'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex justify-center py-14"><Loader2 className="size-6 animate-spin text-[#006B5E]" /></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="space-y-2.5">
            {suppliers.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#CDD5D2] bg-white p-8 text-center text-xs text-[#6F7F7D]">
                {isFr
                  ? <>Aucun fournisseur. Cliquez sur <strong>Créer Fournisseur</strong> pour démarrer.</>
                  : <>No suppliers yet. Click <strong>Provision Supplier</strong> to onboard Supplier #1.</>}
              </div>
            ) : (
              suppliers.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelected(s)}
                  className={`w-full rounded-[12px] border p-3.5 text-left transition-all ${
                    selected?.id === s.id ? 'border-[#006B5E] bg-[#E6F3F1]' : 'border-[#E2E5E1] bg-white hover:border-[#B9DDD7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate text-sm text-[#122D2B]">{s.trade_name || s.legal_name}</strong>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      s.kyb_status === 'approved' ? 'bg-white text-[#006B5E]' : 'bg-[#FEF5E4] text-[#9A5B00]'
                    }`}>
                      {kybStatusLabel(s.kyb_status, isFr)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#4A5A58]">
                    {s.city} · {categoryLabel(s.primary_category, isFr)} {s.rccm_number ? `· ${s.rccm_number}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>

          {selected && (
            <div className="flex flex-col gap-3.5 rounded-[14px] border-2 border-[#006B5E] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[16px] text-[#122D2B]">{selected.legal_name}</strong>
                <span className="rounded-full bg-[#E6F3F1] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#006B5E]">
                  {kybStatusLabel(selected.kyb_status, isFr)}
                </span>
              </div>

              <div className="rounded-[11px] border border-[#E2E5E1] bg-[#F6F7F4] p-3.5 text-xs leading-relaxed text-[#4A5A58]">
                <div>· <strong>RCCM :</strong> {selected.rccm_number || (isFr ? 'En attente' : 'Pending')} · <strong>NIU :</strong> {selected.niu_number || (isFr ? 'En attente' : 'Pending')}</div>
                <div>· <strong>{isFr ? 'Dépôt :' : 'Depot:'}</strong> {selected.city} {selected.depot_address ? `— ${selected.depot_address}` : ''}</div>
                <div>· <strong>{isFr ? 'Banque :' : 'Bank Match:'}</strong> {selected.bank_name || (isFr ? 'En attente' : 'Pending')} — {selected.bank_account_holder || selected.legal_name} {selected.bank_rib_iban ? `(${selected.bank_rib_iban})` : ''}</div>
                <div>· <strong>{isFr ? 'Flotte & délai :' : 'Fleet & Lead Time:'}</strong> {selected.fleet_summary || selected.lead_time_label}</div>
                <div className="mt-2 flex flex-wrap gap-3">
                  {selected.rccm_doc_url && <a href={selected.rccm_doc_url} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">{isFr ? 'Ouvrir RCCM ↗' : 'Open RCCM ↗'}</a>}
                  {selected.niu_doc_url && <a href={selected.niu_doc_url} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">{isFr ? 'Ouvrir NIU ↗' : 'Open NIU ↗'}</a>}
                  {selected.director_id_url && <a href={selected.director_id_url} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">{isFr ? 'Ouvrir CNI Gérant ↗' : 'Open Director ID ↗'}</a>}
                </div>
              </div>

              <div className="rounded-[11px] border border-[#B9DDD7] bg-[#E6F3F1] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <strong className="text-[#122D2B]">
                      {isFr ? `Catalogue magasin (${products.length} articles)` : `Storefront Catalogue (${products.length} items)`}
                    </strong>
                    <div className="text-[11px] text-[#4A5A58]">
                      {isFr ? 'Importez le fichier Excel ou CSV du fournisseur ici.' : 'Upload Supplier’s Excel or CSV sheet directly here.'}
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#B9DDD7] bg-white px-3 py-1.5 text-xs font-bold text-[#006B5E]">
                    <FileSpreadsheet className="size-4" /> {isFr ? 'Importer Excel / CSV' : 'Import Excel / CSV'}
                    <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => void handleSheet(e.target.files?.[0] ?? null)} />
                  </label>
                </div>

                {importRows.length > 0 && (
                  <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs">
                    <span>
                      <strong>{importRows.length}</strong> {isFr ? 'lignes prêtes' : 'rows parsed & ready'}
                    </span>
                    <button type="button" disabled={busy} onClick={() => void confirmImport()} className="inline-flex items-center gap-1 rounded-[7px] bg-[#006B5E] px-3 py-1 font-bold text-white">
                      <Upload className="size-3.5" /> {isFr ? 'Publier' : 'Publish Items'}
                    </button>
                  </div>
                )}

                {products.length > 0 && (
                  <div className="max-h-32 space-y-1 overflow-y-auto text-xs">
                    {products.slice(0, 6).map(p => (
                      <div key={p.id} className="flex justify-between rounded bg-white px-2.5 py-1.5">
                        <span className="truncate font-semibold text-[#122D2B]">{p.name}</span>
                        <span className="mono font-bold text-[#006B5E]">{formatXaf(p.price_xaf)}/{p.unit}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <textarea
                rows={2}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder={isFr ? 'Notes de validation Admin (contrôle ou révisions demandées)…' : 'Admin review notes (spot-check confirmation or requested revisions)…'}
                className="w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2 text-xs"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReview('approved')}
                  className="flex-1 rounded-[10px] bg-[#006B5E] py-2.5 text-xs font-bold text-white hover:bg-[#00574D] disabled:opacity-50"
                >
                  {isFr ? 'Approuver & Publier ✓' : 'Approve & Publish to Marketplace ✓'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReview('rejected')}
                  className="rounded-[10px] border border-[#F5D79E] bg-[#FEF5E4] px-3.5 py-2.5 text-xs font-bold text-[#9A5B00]"
                >
                  {isFr ? 'Demander modifications' : 'Request Changes'}
                </button>
              </div>
              <p className="text-[11px] text-[#6F7F7D]">
                {isFr
                  ? 'L’approbation active immédiatement le fournisseur avec badge KYB vérifié.'
                  : 'Approving immediately publishes this supplier with a verified KYB badge on the Marketplace.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
