import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type SupplierKybStatus = 'draft' | 'pending_review' | 'approved' | 'rejected' | 'suspended';

type SupplierCategory =
  | 'cement'
  | 'steel'
  | 'aggregates'
  | 'roofing'
  | 'finishing'
  | 'plumbing_electrical'
  | 'general';

interface SupplierRow {
  id: string;
  owner_user_id: string | null;
  legal_name: string;
  trade_name: string | null;
  primary_category: SupplierCategory;
  city: string;
  depot_address: string | null;
  delivery_zones: string[];
  lead_time_label: string;
  contact_email: string | null;
  contact_phone: string | null;
  kyb_status: SupplierKybStatus;
  rccm_number: string | null;
  rccm_doc_url: string | null;
  niu_number: string | null;
  niu_doc_url: string | null;
  director_id_url: string | null;
  yard_photo_urls: string[];
  kyb_submitted_at: string | null;
  kyb_notes: string | null;
  approved_at: string | null;
  bank_name: string | null;
  bank_account_holder: string | null;
  bank_rib_iban: string | null;
  bank_swift: string | null;
  momo_provider: string | null;
  momo_phone: string | null;
  created_at: string;
}

interface SupplierProductRow {
  id: string;
  supplier_id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  price_xaf: number;
  stock_quantity: number;
  stock_status: string;
  is_active: boolean;
}

const CATEGORIES: { value: SupplierCategory; en: string; fr: string }[] = [
  { value: 'cement', en: 'Cement & Blocks', fr: 'Ciment & Parpaings' },
  { value: 'steel', en: 'Steel & Rebar', fr: 'Fer & Acier' },
  { value: 'aggregates', en: 'Sand & Gravel', fr: 'Sable & Gravier' },
  { value: 'roofing', en: 'Roofing & Timber', fr: 'Toiture & Bois' },
  { value: 'finishing', en: 'Tiles, Paint & Finishing', fr: 'Carrelage, Peinture & Finitions' },
  { value: 'plumbing_electrical', en: 'Plumbing & Electrical', fr: 'Plomberie & Électricité' },
  { value: 'general', en: 'General Hardware', fr: 'Quincaillerie Générale' },
];

function formatXaf(val: number): string {
  return `${new Intl.NumberFormat('en-US').format(Math.round(val))} XAF`;
}

function categoryLabel(cat: string, isFr: boolean): string {
  const hit = CATEGORIES.find(c => c.value === cat);
  if (!hit) return cat;
  return isFr ? hit.fr : hit.en;
}

function statusMeta(status: SupplierKybStatus, isFr: boolean): { label: string; cls: string } {
  switch (status) {
    case 'approved':
      return {
        label: isFr ? 'Approuvé' : 'Approved',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
      };
    case 'pending_review':
      return {
        label: isFr ? 'En attente KYB' : 'Pending Review',
        cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
      };
    case 'rejected':
      return {
        label: isFr ? 'Modifications requises' : 'Needs Changes',
        cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60',
      };
    case 'suspended':
      return {
        label: isFr ? 'Suspendu' : 'Suspended',
        cls: 'bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
      };
    default:
      return {
        label: isFr ? 'Brouillon' : 'Draft',
        cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
      };
  }
}

export default function AdminSuppliersPage() {
  const { lang } = useLanguage();
  const isFr = lang === 'fr';

  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [productCounts, setProductCounts] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [products, setProducts] = useState<SupplierProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SupplierKybStatus>('all');
  const [notes, setNotes] = useState('');

  // Quick Add Supplier panel
  const [showAdd, setShowAdd] = useState(false);
  const [newLegalName, setNewLegalName] = useState('');
  const [newCity, setNewCity] = useState('Douala');
  const [newCategory, setNewCategory] = useState<SupplierCategory>('cement');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newStatus, setNewStatus] = useState<SupplierKybStatus>('pending_review');

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: supErr } = await supabase
        .from('suppliers')
        .select('*')
        .order('created_at', { ascending: false });
      if (supErr) throw supErr;
      const rows = (data ?? []).map((r: any) => ({
        ...r,
        delivery_zones: Array.isArray(r.delivery_zones) ? r.delivery_zones : [],
        yard_photo_urls: Array.isArray(r.yard_photo_urls) ? r.yard_photo_urls : [],
      })) as SupplierRow[];
      setSuppliers(rows);
      setSelectedId(prev => (prev && rows.some(s => s.id === prev) ? prev : rows[0]?.id ?? null));

      if (rows.length > 0) {
        const { data: prodData } = await supabase
          .from('supplier_products')
          .select('supplier_id')
          .in('supplier_id', rows.map(s => s.id));
        const counts: Record<string, number> = {};
        for (const p of prodData ?? []) {
          const sid = String((p as any).supplier_id);
          counts[sid] = (counts[sid] ?? 0) + 1;
        }
        setProductCounts(counts);
      } else {
        setProductCounts({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const selected = useMemo(
    () => suppliers.find(s => s.id === selectedId) ?? null,
    [suppliers, selectedId],
  );

  useEffect(() => {
    if (!selected) {
      setProducts([]);
      setNotes('');
      return;
    }
    setNotes(selected.kyb_notes ?? '');
    let alive = true;
    setLoadingProducts(true);
    void (async () => {
      try {
        const { data } = await supabase
          .from('supplier_products')
          .select('id, supplier_id, sku, name, category, unit, price_xaf, stock_quantity, stock_status, is_active')
          .eq('supplier_id', selected.id)
          .order('created_at', { ascending: false });
        if (alive) setProducts((data ?? []) as SupplierProductRow[]);
      } finally {
        if (alive) setLoadingProducts(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [selected?.id, selected?.kyb_notes]);

  const stats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let draft = 0;
    for (const s of suppliers) {
      if (s.kyb_status === 'pending_review') pending += 1;
      else if (s.kyb_status === 'approved') approved += 1;
      else if (s.kyb_status === 'draft') draft += 1;
    }
    return { total: suppliers.length, pending, approved, draft };
  }, [suppliers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return suppliers.filter(s => {
      if (statusFilter !== 'all' && s.kyb_status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.legal_name.toLowerCase().includes(q)
        || (s.trade_name ?? '').toLowerCase().includes(q)
        || s.city.toLowerCase().includes(q)
        || (s.contact_email ?? '').toLowerCase().includes(q)
        || (s.rccm_number ?? '').toLowerCase().includes(q)
        || (s.niu_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [suppliers, statusFilter, query]);

  async function handleReview(decision: 'approved' | 'rejected' | 'suspended' | 'pending_review') {
    if (!selected || busy) return;
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('admin_review_supplier_kyb', {
        p_supplier_id: selected.id,
        p_decision: decision,
        p_notes: notes.trim() || null,
      });
      if (rpcErr) throw rpcErr;
      setFeedback(
        decision === 'approved'
          ? (isFr ? `${selected.legal_name} approuvé et activé.` : `${selected.legal_name} approved & live for procurement RFQs.`)
          : decision === 'rejected'
            ? (isFr ? `Modifications demandées à ${selected.legal_name}.` : `Requested KYB updates from ${selected.legal_name}.`)
            : (isFr ? `Statut mis à jour pour ${selected.legal_name}.` : `Updated status for ${selected.legal_name}.`),
      );
      await loadSuppliers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update supplier status');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!newLegalName.trim() || busy) return;
    setBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const { data, error: insErr } = await supabase
        .from('suppliers')
        .insert({
          legal_name: newLegalName.trim(),
          city: newCity.trim() || 'Douala',
          primary_category: newCategory,
          contact_email: newEmail.trim() || null,
          contact_phone: newPhone.trim() || null,
          kyb_status: newStatus,
          delivery_zones: [newCity.trim() || 'Douala'],
          lead_time_label: 'Same-day / 24h',
        })
        .select('id, legal_name')
        .single();
      if (insErr) throw insErr;
      setShowAdd(false);
      setNewLegalName('');
      setNewEmail('');
      setNewPhone('');
      setFeedback(
        isFr
          ? `${data.legal_name} ajouté à l’annuaire fournisseurs.`
          : `Added ${data.legal_name} to the supplier directory.`,
      );
      await loadSuppliers();
      setSelectedId(data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create supplier');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            {isFr ? 'Fournisseurs' : 'Suppliers'}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isFr
              ? 'Gérez les fournisseurs inscrits sur Groundwork Supplies, validez leurs dossiers KYB et consultez leurs prix de référence.'
              : 'Review suppliers registered via Groundwork Supplies, verify KYB documents, and inspect baseline retail catalogs.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSuppliers()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            {isFr ? 'Actualiser' : 'Refresh'}
          </button>
          <a
            href="https://supplies.tryjalla.com"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            {isFr ? 'Portail Supplies' : 'Supplies Portal'}
            <ExternalLink className="size-3.5" />
          </a>
          <Link
            to="/admin/procurement"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <Package className="size-3.5" />
            {isFr ? 'Achats' : 'Procurement Ops'}
          </Link>
          <button
            type="button"
            onClick={() => setShowAdd(v => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#006B5E] px-3.5 text-xs font-bold text-white transition hover:bg-[#00584D]"
          >
            {showAdd ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
            {isFr ? 'Ajouter un fournisseur' : 'Add Supplier'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold text-muted-foreground">
            {isFr ? 'Total fournisseurs' : 'Total Suppliers'}
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-foreground">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            {isFr ? 'En attente de validation' : 'Pending KYB Review'}
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-amber-900 dark:text-amber-200">
            {stats.pending}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {isFr ? 'Approuvés & actifs' : 'Approved & Live'}
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-emerald-900 dark:text-emerald-200">
            {stats.approved}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold text-muted-foreground">
            {isFr ? 'Inscriptions en cours' : 'Draft / Onboarding'}
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-foreground">{stats.draft}</p>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="size-4" />
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Quick Add Supplier Form */}
      {showAdd && (
        <form
          onSubmit={e => void handleCreateSupplier(e)}
          className="rounded-2xl border border-border bg-card p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">
              {isFr ? 'Nouveau fournisseur (saisie admin)' : 'Provision New Supplier'}
            </h2>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {isFr ? 'Fermer' : 'Cancel'}
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-semibold text-foreground">
              {isFr ? 'Nom légal de l’entreprise *' : 'Legal Company Name *'}
              <input
                required
                value={newLegalName}
                onChange={e => setNewLegalName(e.target.value)}
                placeholder="e.g. Quincaillerie Fokou SARL"
                className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-foreground">
              {isFr ? 'Ville du dépôt *' : 'Depot City *'}
              <input
                required
                value={newCity}
                onChange={e => setNewCity(e.target.value)}
                placeholder="Douala"
                className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-foreground">
              {isFr ? 'Catégorie principale' : 'Primary Category'}
              <select
                value={newCategory}
                onChange={e => setNewCategory(e.target.value as SupplierCategory)}
                className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              >
                {CATEGORIES.map(c => (
                  <option key={c.value} value={c.value}>
                    {isFr ? c.fr : c.en}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-foreground">
              {isFr ? 'E-mail de contact' : 'Contact Email'}
              <input
                type="email"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
                placeholder="sales@supplier.cm"
                className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-foreground">
              {isFr ? 'Téléphone / WhatsApp' : 'Phone / WhatsApp'}
              <input
                value={newPhone}
                onChange={e => setNewPhone(e.target.value)}
                placeholder="+237 6XX XXX XXX"
                className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-foreground">
              {isFr ? 'Statut initial' : 'Initial Status'}
              <select
                value={newStatus}
                onChange={e => setNewStatus(e.target.value as SupplierKybStatus)}
                className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="pending_review">{isFr ? 'En attente KYB' : 'Pending Review'}</option>
                <option value="approved">{isFr ? 'Approuvé' : 'Approved'}</option>
                <option value="draft">{isFr ? 'Brouillon' : 'Draft'}</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#006B5E] px-4 text-xs font-bold text-white hover:bg-[#00584D] disabled:opacity-50"
            >
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              {isFr ? 'Créer le fournisseur' : 'Save Supplier'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Status Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={isFr ? 'Rechercher nom, ville, RCCM, e-mail…' : 'Search company, city, RCCM, email…'}
            className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-[#006B5E]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['all', isFr ? 'Tous' : 'All'],
            ['pending_review', isFr ? 'En attente' : 'Pending'],
            ['approved', isFr ? 'Approuvés' : 'Approved'],
            ['draft', isFr ? 'Brouillons' : 'Draft'],
            ['rejected', isFr ? 'À corriger' : 'Needs Changes'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                statusFilter === key
                  ? 'bg-[#122D2B] text-white dark:bg-[#006B5E]'
                  : 'border border-border bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Directory & KYB Review Desk */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-border bg-card py-16 text-sm text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" />
          {isFr ? 'Chargement des fournisseurs…' : 'Loading suppliers…'}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
          <Store className="mx-auto size-9 text-muted-foreground/60" />
          <p className="mt-3 text-sm font-bold text-foreground">
            {isFr ? 'Aucun fournisseur trouvé' : 'No suppliers found'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {isFr
              ? 'Les fournisseurs inscrits sur supplies.tryjalla.com apparaîtront automatiquement ici.'
              : 'Suppliers who register on supplies.tryjalla.com will appear here automatically, or click "Add Supplier" above.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[0.95fr_1.35fr]">
          {/* Left Supplier List */}
          <div className="space-y-2.5">
            {filtered.map(sup => {
              const meta = statusMeta(sup.kyb_status, isFr);
              const active = sup.id === selected?.id;
              return (
                <button
                  key={sup.id}
                  type="button"
                  onClick={() => setSelectedId(sup.id)}
                  className={cn(
                    'w-full rounded-xl border p-4 text-left transition',
                    active
                      ? 'border-[#006B5E] bg-[#006B5E]/[0.05] ring-2 ring-[#006B5E]/20 dark:bg-emerald-950/25'
                      : 'border-border bg-card hover:border-foreground/25',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">{sup.legal_name}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="size-3 shrink-0" />
                        <span>{sup.city}</span>
                        <span>·</span>
                        <span>{categoryLabel(sup.primary_category, isFr)}</span>
                      </p>
                    </div>
                    <span className={cn('shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold', meta.cls)}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {productCounts[sup.id] ?? 0} {isFr ? 'articles catalogue' : 'catalog items'}
                    </span>
                    <span>
                      {new Date(sup.created_at).toLocaleDateString(isFr ? 'fr-FR' : 'en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Selected Supplier Detail & KYB Approval Desk */}
          {selected && (
            <div className="space-y-5 rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 className="size-4 text-[#006B5E]" />
                    <h2 className="text-lg font-extrabold text-foreground">{selected.legal_name}</h2>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {selected.city}
                    {selected.depot_address ? ` · ${selected.depot_address}` : ''} ·{' '}
                    {categoryLabel(selected.primary_category, isFr)}
                  </p>
                </div>
                <span
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-bold',
                    statusMeta(selected.kyb_status, isFr).cls,
                  )}
                >
                  {statusMeta(selected.kyb_status, isFr).label}
                </span>
              </div>

              {/* Contact + KYB Grid */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3.5 text-xs">
                  <p className="font-bold uppercase tracking-wider text-muted-foreground">
                    {isFr ? 'Coordonnées & Dépôt' : 'Contact & Depot'}
                  </p>
                  <p className="flex items-center gap-2 text-foreground">
                    <Mail className="size-3.5 text-muted-foreground" />
                    <span>{selected.contact_email || '—'}</span>
                  </p>
                  <p className="flex items-center gap-2 text-foreground">
                    <Phone className="size-3.5 text-muted-foreground" />
                    <span>{selected.contact_phone || '—'}</span>
                  </p>
                  <p className="text-muted-foreground">
                    <strong className="text-foreground">{isFr ? 'Zones :' : 'Zones:'}</strong>{' '}
                    {selected.delivery_zones.length > 0 ? selected.delivery_zones.join(', ') : selected.city}
                  </p>
                  <p className="text-muted-foreground">
                    <strong className="text-foreground">{isFr ? 'Délai :' : 'Lead time:'}</strong>{' '}
                    {selected.lead_time_label || '—'}
                  </p>
                </div>

                <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3.5 text-xs">
                  <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-muted-foreground">
                    <Landmark className="size-3.5" />
                    {isFr ? 'Banque & Règlement' : 'Bank & Settlement'}
                  </p>
                  <p className="text-muted-foreground">
                    <strong className="text-foreground">{isFr ? 'Banque :' : 'Bank:'}</strong>{' '}
                    {selected.bank_name || '—'}
                  </p>
                  <p className="text-muted-foreground">
                    <strong className="text-foreground">{isFr ? 'Titulaire :' : 'Holder:'}</strong>{' '}
                    {selected.bank_account_holder || '—'}
                  </p>
                  <p className="break-all text-muted-foreground">
                    <strong className="text-foreground">RIB / IBAN:</strong> {selected.bank_rib_iban || '—'}
                  </p>
                  {selected.momo_phone && (
                    <p className="text-muted-foreground">
                      <strong className="text-foreground">Mobile Money:</strong> {selected.momo_phone}
                    </p>
                  )}
                </div>
              </div>

              {/* Legal KYB Documents */}
              <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3.5 text-xs">
                <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-muted-foreground">
                  <FileText className="size-3.5" />
                  {isFr ? 'Documents KYB (Cameroun)' : 'KYB Legal Documents'}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-foreground">RCCM:</span>{' '}
                    <span className="text-muted-foreground">{selected.rccm_number || 'Not provided'}</span>
                    {selected.rccm_doc_url && (
                      <a
                        href={selected.rccm_doc_url}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 font-bold text-[#006B5E] underline"
                      >
                        {isFr ? 'Voir PDF' : 'View file'}
                      </a>
                    )}
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">NIU:</span>{' '}
                    <span className="text-muted-foreground">{selected.niu_number || 'Not provided'}</span>
                    {selected.niu_doc_url && (
                      <a
                        href={selected.niu_doc_url}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 font-bold text-[#006B5E] underline"
                      >
                        {isFr ? 'Voir PDF' : 'View file'}
                      </a>
                    )}
                  </div>
                </div>
                {selected.director_id_url && (
                  <p>
                    <a
                      href={selected.director_id_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-[#006B5E] underline"
                    >
                      {isFr ? 'Voir pièce d’identité du gérant ↗' : 'View Director ID ↗'}
                    </a>
                  </p>
                )}
              </div>

              {/* Baseline Retail Catalog Preview */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {isFr ? `Catalogue prix magasin (${products.length})` : `Baseline Retail Catalog (${products.length})`}
                </p>
                {loadingProducts ? (
                  <p className="text-xs text-muted-foreground">{isFr ? 'Chargement…' : 'Loading…'}</p>
                ) : products.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    {isFr
                      ? 'Aucun prix magasin enregistré pour le moment.'
                      : 'No baseline retail prices uploaded yet.'}
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/50 text-[11px] uppercase text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">{isFr ? 'Produit' : 'Product'}</th>
                          <th className="px-3 py-2">{isFr ? 'Prix magasin' : 'Retail Price'}</th>
                          <th className="px-3 py-2">{isFr ? 'Stock' : 'Stock'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {products.map(p => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-medium text-foreground">
                              {p.name}{' '}
                              <span className="text-muted-foreground">/ {p.unit}</span>
                            </td>
                            <td className="px-3 py-2 font-bold tabular-nums text-foreground">
                              {formatXaf(p.price_xaf)}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">{p.stock_quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Admin KYB Review Actions */}
              <div className="space-y-3 border-t border-border pt-4">
                <label className="block text-xs font-bold text-foreground">
                  {isFr ? 'Notes de révision KYB (visibles par le fournisseur si rejeté)' : 'KYB Review Notes'}
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder={
                      isFr
                        ? 'Ex : RCCM vérifié, RIB conforme…'
                        : 'e.g. RCCM verified, RIB matches company name…'
                    }
                    className="mt-1.5 w-full rounded-xl border border-border bg-background p-3 text-xs text-foreground outline-none focus:border-[#006B5E]"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReview('approved')}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#006B5E] px-4 text-xs font-bold text-white transition hover:bg-[#00584D] disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                    {isFr ? 'Approuver le fournisseur' : 'Approve Supplier'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReview('rejected')}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <ShieldAlert className="size-3.5" />
                    {isFr ? 'Demander des modifications' : 'Request Changes'}
                  </button>
                  {selected.kyb_status !== 'suspended' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReview('suspended')}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-muted-foreground hover:text-red-600 disabled:opacity-50"
                    >
                      {isFr ? 'Suspendre' : 'Suspend'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
