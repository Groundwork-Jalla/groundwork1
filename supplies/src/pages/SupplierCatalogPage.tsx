import { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, Loader2, Trash2, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { categoryLabel, useI18n } from '@/i18n';
import {
  approxUsdFromXaf,
  bulkImportSupplierProducts,
  deleteSupplierProduct,
  fetchSupplierProducts,
  formatXaf,
  parseCatalogSpreadsheet,
  SUPPLIER_CATEGORIES,
  upsertSupplierProduct,
  type ParsedCatalogRow,
  type SupplierCategory,
  type SupplierProduct,
} from '@/lib/suppliers';

export default function SupplierCatalogPage() {
  const { mySupplier } = useAuth();
  const { isFr } = useI18n();
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<SupplierProduct | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SupplierCategory>('cement');
  const [unit, setUnit] = useState('bag');
  const [priceXaf, setPriceXaf] = useState('');
  const [moq, setMoq] = useState('1');
  const [stockQty, setStockQty] = useState('100');
  const [leadTime, setLeadTime] = useState('Same-day');
  const [vatIncluded, setVatIncluded] = useState(true);

  const [importRows, setImportRows] = useState<ParsedCatalogRow[]>([]);

  const loadProducts = useCallback(async () => {
    if (!mySupplier?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setProducts(await fetchSupplierProducts(mySupplier.id));
    } finally {
      setLoading(false);
    }
  }, [mySupplier?.id]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  function startNew() {
    setEditing(null);
    setSku(`SKU-${String(products.length + 1).padStart(3, '0')}`);
    setName('');
    setCategory(mySupplier?.primary_category ?? 'cement');
    setUnit(isFr ? 'sac' : 'bag');
    setPriceXaf('');
    setMoq('1');
    setStockQty('100');
    setLeadTime(isFr ? 'Même jour' : 'Same-day');
    setVatIncluded(true);
    setShowAdd(true);
  }

  function startEdit(p: SupplierProduct) {
    setEditing(p);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setUnit(p.unit);
    setPriceXaf(String(p.price_xaf));
    setMoq(String(p.moq));
    setStockQty(String(p.stock_quantity));
    setLeadTime(p.lead_time);
    setVatIncluded(p.vat_included);
    setShowAdd(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!mySupplier?.id || !name.trim() || !Number(priceXaf)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const qty = Math.max(0, Number(stockQty) || 0);
      await upsertSupplierProduct(mySupplier.id, {
        id: editing?.id,
        sku: sku || `SKU-${Date.now().toString().slice(-4)}`,
        name,
        category,
        unit: unit || (isFr ? 'unité' : 'unit'),
        price_xaf: Number(priceXaf),
        moq: Math.max(1, Number(moq) || 1),
        stock_quantity: qty,
        stock_status: qty > 15 ? 'in_stock' : qty > 0 ? 'low_stock' : 'out_of_stock',
        lead_time: leadTime || 'Same-day',
        vat_included: vatIncluded,
      });
      setShowAdd(false);
      setEditing(null);
      setFeedback(
        editing
          ? (isFr ? `« ${name} » mis à jour.` : `Updated "${name}".`)
          : (isFr ? `« ${name} » publié dans votre catalogue magasin !` : `"${name}" published live to your storefront!`),
      );
      await loadProducts();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec de l’enregistrement' : 'Save failed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    setFeedback(null);
    try {
      const parsed = parseCatalogSpreadsheet(await file.arrayBuffer());
      if (!parsed.length) {
        setFeedback(
          isFr
            ? 'Aucune ligne valide trouvée — vérifiez que votre Excel/CSV contient les colonnes Produit et Prix (XAF).'
            : 'No valid product rows found — ensure your Excel/CSV has Product Name and Price (XAF) columns.',
        );
        return;
      }
      setImportRows(parsed);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Impossible de lire le fichier' : 'Could not read spreadsheet'));
    }
  }

  async function handleBulkImport() {
    if (!mySupplier?.id || !importRows.length) return;
    setBusy(true);
    setFeedback(null);
    try {
      const created = await bulkImportSupplierProducts(mySupplier.id, importRows);
      setImportRows([]);
      setFeedback(
        isFr
          ? `${created.length} produit(s) importé(s) dans votre catalogue Groundwork !`
          : `Imported ${created.length} products into your live Groundwork catalog!`,
      );
      await loadProducts();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : (isFr ? 'Échec de l’import' : 'Bulk import failed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(p: SupplierProduct) {
    setBusy(true);
    try {
      await deleteSupplierProduct(p.id);
      setFeedback(isFr ? `« ${p.name} » supprimé.` : `Removed "${p.name}".`);
      await loadProducts();
    } finally {
      setBusy(false);
    }
  }

  if (!mySupplier) {
    return (
      <div className="rounded-[14px] border border-[#E2E5E1] bg-white p-8 text-center text-xs text-[#6F7F7D]">
        {isFr
          ? 'Connectez-vous avec un compte fournisseur pour gérer votre catalogue magasin.'
          : 'Sign in with a supplier account to manage your catalog.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.65px] text-[#006B5E]">
            {isFr ? 'Référence Prix Magasin' : 'Store Retail Benchmark'}
          </div>
          <h1 className="mt-0.5 text-[23px] font-extrabold tracking-[-0.5px] text-[#122D2B]">
            {isFr ? 'Catalogue Prix Magasin' : 'Store Retail Catalog'}
          </h1>
          <p className="mt-1 text-xs font-medium text-[#4A5A58]">
            {isFr
              ? 'Vos prix comptoir habituels (XAF) · Modifiez à tout moment selon le marché.'
              : 'Your normal walk-in prices (XAF) · Update anytime prices change.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#B9DDD7] bg-[#E6F3F1] px-3.5 py-2 text-[12px] font-bold text-[#006B5E] hover:bg-[#d8ede9]">
            <FileSpreadsheet className="size-4" />
            {isFr ? 'Importer Excel / CSV' : 'Import Excel / CSV'}
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => void handleFileSelect(e.target.files?.[0] ?? null)} />
          </label>
          <button
            type="button"
            onClick={startNew}
            className="rounded-[10px] bg-[#006B5E] px-4 py-2 text-[12.5px] font-bold text-white hover:bg-[#00574D]"
          >
            {isFr ? '+ Ajouter un matériau' : '+ Add New Material'}
          </button>
        </div>
      </div>

      {feedback && (
        <div role="status" className="rounded-[11px] border border-[#B9DDD7] bg-[#E6F3F1] px-4 py-3 text-xs font-bold text-[#122D2B]">
          {feedback}
        </div>
      )}

      {importRows.length > 0 && (
        <div className="space-y-3 rounded-[14px] border-2 border-[#006B5E] bg-[#E6F3F1] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-sm text-[#122D2B]">
                {isFr
                  ? `${importRows.length} produit(s) lu(s) depuis votre fichier`
                  : `Parsed ${importRows.length} product(s) from your spreadsheet`}
              </strong>
              <p className="text-xs text-[#4A5A58]">
                {isFr
                  ? `Aperçu des ${Math.min(6, importRows.length)} premières lignes avant publication.`
                  : `Showing first ${Math.min(6, importRows.length)} rows before publishing.`}
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setImportRows([])} className="rounded-[9px] border border-[#E2E5E1] bg-white px-3 py-1.5 text-xs font-bold">
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkImport()}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#006B5E] px-4 py-1.5 text-xs font-bold text-white"
              >
                <Upload className="size-3.5" />
                {isFr ? `Publier ${importRows.length} articles` : `Publish ${importRows.length} Items`}
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-[10px] border border-[#E2E5E1] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#122D2B] text-white">
                <tr>
                  <th className="px-3 py-2">SKU</th>
                  <th className="px-3 py-2">{isFr ? 'Matériau' : 'Material'}</th>
                  <th className="px-3 py-2">{isFr ? 'Prix (XAF)' : 'Price (XAF)'}</th>
                  <th className="px-3 py-2">{isFr ? 'Unité' : 'Unit'}</th>
                  <th className="px-3 py-2">MOQ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E1]">
                {importRows.slice(0, 6).map((r, i) => (
                  <tr key={`${r.sku}-${i}`}>
                    <td className="mono px-3 py-2 text-[#6F7F7D]">{r.sku}</td>
                    <td className="px-3 py-2 font-bold text-[#122D2B]">{r.name}</td>
                    <td className="mono px-3 py-2 font-bold text-[#006B5E]">{formatXaf(r.price_xaf)}</td>
                    <td className="px-3 py-2">{r.unit}</td>
                    <td className="mono px-3 py-2">{r.moq}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAdd && (
        <form onSubmit={e => void handleSave(e)} className="space-y-3 rounded-[14px] border border-[#006B5E] bg-[#E6F3F1] p-4">
          <strong className="text-[13.5px] text-[#122D2B]">
            {editing
              ? (isFr ? `Modifier ${editing.name}` : `Edit ${editing.name}`)
              : (isFr ? 'Publier un nouveau matériau' : 'Publish New Construction Material')}
          </strong>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input required value={name} onChange={e => setName(e.target.value)} placeholder={isFr ? 'Nom du matériau (ex. Cimencam 42.5R 50kg) *' : 'Material Name (e.g. Cimencam 42.5R 50kg) *'} className="rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs sm:col-span-2" />
            <input value={sku} onChange={e => setSku(e.target.value)} placeholder="SKU (ex. CIM-425)" className="mono rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <select value={category} onChange={e => setCategory(e.target.value as SupplierCategory)} className="rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs font-semibold">
              {SUPPLIER_CATEGORIES.map(c => <option key={c} value={c}>{categoryLabel(c, isFr)}</option>)}
            </select>
            <input required type="number" inputMode="numeric" min={1} value={priceXaf} onChange={e => setPriceXaf(e.target.value)} placeholder={isFr ? 'Prix magasin normal XAF (ex. 5300) *' : 'Normal Store Retail Price XAF (e.g. 5300) *'} className="mono min-h-[42px] rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-sm font-bold" />
            <input required value={unit} onChange={e => setUnit(e.target.value)} placeholder={isFr ? 'Unité (sac, barre, m², camion) *' : 'Unit (bag, bar, m², truck) *'} className="rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <input type="number" min={0} value={stockQty} onChange={e => setStockQty(e.target.value)} placeholder={isFr ? 'Qté stock' : 'Stock Qty'} className="mono rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <input type="number" min={1} value={moq} onChange={e => setMoq(e.target.value)} placeholder={isFr ? 'Qté min (défaut 1)' : 'MOQ (default 1)'} className="mono rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <input value={leadTime} onChange={e => setLeadTime(e.target.value)} placeholder={isFr ? 'Délai (Même jour / 24h)' : 'Lead time (Same-day / 24h)'} className="rounded-[10px] border border-[#E2E5E1] bg-white px-3 py-2 text-xs" />
            <label className="flex items-center gap-2 text-xs font-bold text-[#122D2B]">
              <input type="checkbox" checked={vatIncluded} onChange={e => setVatIncluded(e.target.checked)} className="size-4 accent-[#006B5E]" />
              {isFr ? 'TVA incluse' : 'VAT / TVA Included'}
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-[8px] bg-[#006B5E] px-4 py-2 text-xs font-bold text-white">
              {editing
                ? (isFr ? 'Enregistrer' : 'Save Changes')
                : (isFr ? 'Publier au catalogue' : 'Publish Live to Storefront')}
            </button>
            <button type="button" onClick={() => { setShowAdd(false); setEditing(null); }} className="rounded-[8px] border border-[#E2E5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#122D2B]">
              {isFr ? 'Annuler' : 'Cancel'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-[14px] border border-[#E2E5E1] bg-white p-4">
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-[#006B5E]" /></div>
        ) : products.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#6F7F7D]">
            {isFr ? (
              <>Aucun produit listé. Cliquez sur <strong>+ Ajouter un matériau</strong> ou <strong>Importer Excel / CSV</strong>.</>
            ) : (
              <>No products listed yet. Click <strong>+ Add New Material</strong> or <strong>Import Excel / CSV</strong> to populate your storefront.</>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-[#E2E5E1] text-left text-[10.5px] uppercase tracking-[0.45px] text-[#6F7F7D]">
                  <th className="px-2.5 py-2">{isFr ? 'SKU / Matériau' : 'SKU / Material'}</th>
                  <th className="px-2.5 py-2">{isFr ? 'Catégorie' : 'Category'}</th>
                  <th className="px-2.5 py-2">{isFr ? 'Prix Magasin (Référence)' : 'Store Retail Price (Benchmark)'}</th>
                  <th className="px-2.5 py-2">{isFr ? 'Stock Dépôt' : 'Depot Stock Health'}</th>
                  <th className="px-2.5 py-2">{isFr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E1]">
                {products.map(p => {
                  const pct = Math.min(100, Math.max(8, p.stock_quantity > 500 ? 92 : Math.round((p.stock_quantity / 200) * 100)));
                  return (
                    <tr key={p.id}>
                      <td className="px-2.5 py-3">
                        <span className="mono text-[11px] text-[#6F7F7D]">{p.sku}</span>
                        <div className="font-bold text-[#122D2B]">{p.name}</div>
                      </td>
                      <td className="px-2.5 py-3">
                        <span className="rounded-full bg-[#ECEFEB] px-2.5 py-0.5 text-[10.5px] font-bold text-[#4A5A58]">
                          {categoryLabel(p.category, isFr)}
                        </span>
                      </td>
                      <td className="mono px-2.5 py-3">
                        <strong className="text-[#122D2B]">{formatXaf(p.price_xaf)}</strong> / {p.unit}
                        <div className="text-[10.5px] text-[#6F7F7D]">
                          ≈ {approxUsdFromXaf(p.price_xaf)} USD · MOQ {p.moq} · {isFr ? 'Màj' : 'Updated'} {new Date(p.updated_at).toLocaleDateString(isFr ? 'fr-FR' : 'en-US')}
                        </div>
                      </td>
                      <td className="px-2.5 py-3 text-xs">
                        {p.stock_quantity} {p.unit}
                        <span className="stock-bar ml-2">
                          <span className="stock-fill" style={{ width: `${pct}%` }} />
                        </span>
                      </td>
                      <td className="px-2.5 py-3">
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => startEdit(p)} className="text-xs font-bold text-[#006B5E] hover:underline">
                            {isFr ? 'Modifier prix' : 'Update Price'}
                          </button>
                          <button type="button" disabled={busy} onClick={() => void handleRemove(p)} aria-label={isFr ? `Supprimer ${p.name}` : `Delete ${p.name}`} className="rounded p-1 text-[#6F7F7D] hover:bg-[#FEF3F2] hover:text-[#B42318]">
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
