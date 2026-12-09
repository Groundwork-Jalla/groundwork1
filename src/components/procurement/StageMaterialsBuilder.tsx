import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Loader2,
  Package,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage, useT } from '@/lib/i18n';
import {
  benchmarkUnitPriceForCity,
  CAMEROON_CITIES,
  CAMEROON_REFERENCE_PRICES,
  formatXaf,
  type ReferenceMaterialItem,
} from '@/lib/procurement/economics';
import {
  createProcurementRequest,
  fetchMyProcurementRequests,
  fetchUserProjectsWithBoqSources,
  uploadStandaloneBoqFile,
  type BoqReferenceMode,
  type ProcurementQuoteRow,
  type ProcurementRequestRow,
  type ProjectProcurementContext,
} from '@/lib/supabase/procurement';
import { cn } from '@/lib/utils';
import { OrderProgressStrip } from './OrderProgressStrip';

interface DraftLine {
  key: string;
  category: string;
  item_name: string;
  preferred_spec: string;
  unit: string;
  quantity: number;
  indicative_unit_xaf: number;
}

const STATUS_META: Record<string, { en: string; fr: string; cls: string }> = {
  submitted: { en: 'Request Received', fr: 'Demande reçue', cls: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-white/80' },
  standardizing: { en: 'Standardizing BOQ', fr: 'Standardisation DQE', cls: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300' },
  sourcing_bids: { en: 'Sourcing Supplier Quotes', fr: 'Consultation fournisseurs', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
  quote_ready: { en: 'Offer Ready to Review', fr: 'Offre prête', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  awaiting_payment: { en: 'Offer Approved · Awaiting Transfer', fr: 'Offre validée · En attente de virement', cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' },
  paid_100: { en: 'Funding Confirmed', fr: 'Fonds confirmés', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  upfront_50_paid: { en: 'Preparing Dispatch', fr: 'Préparation expédition', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200' },
  dispatched: { en: 'Truck En Route', fr: 'En cours de livraison', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200' },
  delivered_verifying: { en: '24h Site Verification', fr: 'Vérification 24h en cours', cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' },
  verified_ready_payout: { en: 'Verified · Ready to Settle', fr: 'Vérifié · Règlement prêt', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  completed: { en: 'Completed · In Ledger', fr: 'Terminé · Au journal', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  disputed: { en: 'Discrepancy Under Review', fr: 'Écart en cours de révision', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200' },
};

export interface StageMaterialsBuilderProps {
  role: 'homeowner' | 'contractor';
  initialProjectId?: string;
  detailBasePath: '/materials' | '/work/materials';
}

export function StageMaterialsBuilder({
  role,
  initialProjectId,
  detailBasePath,
}: StageMaterialsBuilderProps) {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const t = useT();
  const fr = lang === 'fr';
  const navigate = useNavigate();

  const [tab, setTab] = useState<'new' | 'requests'>('new');
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectProcurementContext[]>([]);
  const [requests, setRequests] = useState<
    Array<ProcurementRequestRow & { itemCount: number; latestQuote: ProcurementQuoteRow | null }>
  >([]);

  // Form state
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId ?? '');
  const [selectedStageId, setSelectedStageId] = useState<string>('');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [selectedTakeoffId, setSelectedTakeoffId] = useState<string>('');
  const [boqMode, setBoqMode] = useState<BoqReferenceMode>('itemized');
  const [city, setCity] = useState<string>('Douala');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [siteContactName, setSiteContactName] = useState<string>('');
  const [siteContactPhone, setSiteContactPhone] = useState<string>('');
  const [targetDate, setTargetDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [uploadedBoq, setUploadedBoq] = useState<{ url: string; name: string } | null>(null);
  const [uploadingBoq, setUploadingBoq] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchUserProjectsWithBoqSources(), fetchMyProcurementRequests()])
      .then(([projList, reqList]) => {
        if (!active) return;
        setProjects(projList);
        setRequests(reqList);
        const preferred =
          (initialProjectId && projList.find(p => p.id === initialProjectId)) || projList[0] || null;
        if (preferred) {
          setSelectedProjectId(preferred.id);
          setCity(preferred.city || 'Douala');
          setDeliveryAddress(preferred.location || '');
          if (preferred.stages[0]) setSelectedStageId(preferred.stages[0].id);
          if (preferred.boqDocuments[0]) setSelectedDocId(preferred.boqDocuments[0].id);
          if (preferred.takeoffs[0]) setSelectedTakeoffId(preferred.takeoffs[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialProjectId]);

  const activeProject = useMemo(
    () => projects.find(p => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  function handleProjectChange(projectId: string) {
    setSelectedProjectId(projectId);
    const proj = projects.find(p => p.id === projectId);
    if (proj) {
      setCity(proj.city || 'Douala');
      setDeliveryAddress(proj.location || '');
      setSelectedStageId(proj.stages[0]?.id ?? '');
      setSelectedDocId(proj.boqDocuments[0]?.id ?? '');
      setSelectedTakeoffId(proj.takeoffs[0]?.id ?? '');
    } else {
      setSelectedStageId('');
      setSelectedDocId('');
      setSelectedTakeoffId('');
    }
  }

  function addCatalogItem(item: ReferenceMaterialItem) {
    setBoqMode('itemized');
    setLines(prev => {
      const existing = prev.find(l => l.key === item.id);
      if (existing) {
        return prev.map(l => (l.key === item.id ? { ...l, quantity: l.quantity + item.defaultQty } : l));
      }
      return [
        ...prev,
        {
          key: item.id,
          category: item.category,
          item_name: fr ? item.nameFr : item.nameEn,
          preferred_spec: item.preferredSpec,
          unit: item.unit,
          quantity: item.defaultQty,
          indicative_unit_xaf: benchmarkUnitPriceForCity(item, city),
        },
      ];
    });
  }

  function prefillFromTakeoff() {
    if (!activeProject) return;
    const takeoff =
      activeProject.takeoffs.find(t => t.id === selectedTakeoffId) ?? activeProject.takeoffs[0];
    if (!takeoff) return;

    const snapshot = Array.isArray(takeoff.lines_snapshot) ? takeoff.lines_snapshot : [];
    const mapped: DraftLine[] = snapshot
      .filter(line => Number(line.qty) > 0)
      .slice(0, 20)
      .map((line, idx) => ({
        key: `takeoff-${takeoff.id}-${idx}`,
        category: String(line.section || 'general').toLowerCase(),
        item_name: String((line.labelKey ? t(line.labelKey) : '') || line.code || `Item ${idx + 1}`),
        preferred_spec: String(line.code || ''),
        unit: String(line.unit || 'unit'),
        quantity: Math.max(1, Math.round(Number(line.qty) || 1)),
        indicative_unit_xaf: Math.max(0, Math.round(Number(line.rate) || 0)),
      }));

    if (mapped.length > 0) {
      setLines(mapped);
      setBoqMode('takeoff_prefilled');
      setSelectedTakeoffId(takeoff.id);
    }
  }

  async function handleOneTapBoqRequest() {
    if (!user?.id || !activeProject) return;
    const doc =
      activeProject.boqDocuments.find(d => d.id === selectedDocId) ?? activeProject.boqDocuments[0];
    if (!doc) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createProcurementRequest({
        projectId: activeProject.id,
        stageId: selectedStageId || null,
        sourceDocumentId: doc.id,
        boqReferenceMode: 'project_boq_only',
        createdByUserId: user.id,
        createdByRole: role,
        homeownerUserId: activeProject.homeownerId ?? (role === 'homeowner' ? user.id : null),
        city,
        deliveryAddress: deliveryAddress.trim() || activeProject.location || city,
        siteContactName,
        siteContactPhone,
        targetDeliveryDate: targetDate,
        boqFileName: doc.file_name,
        notes:
          notes.trim() ||
          (fr
            ? `Demande liée directement au DQE existant du projet (${doc.file_name}). Merci de standardiser les lots pour l'étape sélectionnée.`
            : `Linked directly to existing project BOQ (${doc.file_name}). Please standardize stage material lines for supplier quotes.`),
        items: [],
      });
      navigate(`${detailBasePath}/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBoqFileUpload(file: File | null) {
    if (!file || !user?.id) return;
    setUploadingBoq(true);
    setError(null);
    try {
      const res = await uploadStandaloneBoqFile(user.id, file);
      setUploadedBoq(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingBoq(false);
    }
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.id) return;
    if (lines.length === 0 && !uploadedBoq && !selectedDocId) {
      setError(
        fr
          ? 'Ajoutez au moins un matériau du catalogue ou joignez un DQE.'
          : 'Add at least one material line from the showroom or attach a BOQ file.',
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const effectiveMode: BoqReferenceMode =
        lines.length === 0 && (selectedDocId || uploadedBoq)
          ? 'project_boq_only'
          : boqMode;

      const created = await createProcurementRequest({
        projectId: activeProject?.id ?? null,
        stageId: selectedStageId || null,
        sourceDocumentId: selectedDocId || null,
        sourceTakeoffId: effectiveMode === 'takeoff_prefilled' ? selectedTakeoffId || null : null,
        boqReferenceMode: effectiveMode,
        createdByUserId: user.id,
        createdByRole: role,
        homeownerUserId: activeProject?.homeownerId ?? (role === 'homeowner' ? user.id : null),
        city,
        deliveryAddress: deliveryAddress.trim() || activeProject?.location || city,
        siteContactName,
        siteContactPhone,
        targetDeliveryDate: targetDate,
        boqFileUrl: uploadedBoq?.url ?? null,
        boqFileName: uploadedBoq?.name ?? null,
        notes,
        items: lines.map(l => ({
          category: l.category,
          item_name: l.item_name,
          preferred_spec: l.preferred_spec,
          unit: l.unit,
          quantity: l.quantity,
          indicative_unit_xaf: l.indicative_unit_xaf,
        })),
      });
      navigate(`${detailBasePath}/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  }

  const filteredCatalog = useMemo(
    () =>
      categoryFilter === 'all'
        ? CAMEROON_REFERENCE_PRICES
        : CAMEROON_REFERENCE_PRICES.filter(i => i.category === categoryFilter),
    [categoryFilter],
  );

  const indicativeTotalXaf = useMemo(
    () => lines.reduce((sum, l) => sum + l.quantity * l.indicative_unit_xaf, 0),
    [lines],
  );

  const hasVaultBoq = (activeProject?.boqDocuments.length ?? 0) > 0;
  const hasTakeoff = (activeProject?.takeoffs.length ?? 0) > 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-3 py-1 text-xs font-semibold text-brand-green dark:bg-emerald-950/60 dark:text-emerald-300">
            <Package className="size-3.5" />
            {fr ? 'Approvisionnement géré · Modèle 70/30' : 'Managed Stage Materials · 70/30 Shared Savings'}
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-brand-near-black dark:text-white">
            {fr ? 'Commander des matériaux' : 'Order Stage Materials'}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-brand-mid-grey">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-off-white px-2.5 py-1 text-brand-near-black dark:bg-white/10 dark:text-white">
              <span className="flex size-4 items-center justify-center rounded-full bg-brand-green text-[10px] font-bold text-white">1</span>
              {fr ? 'DQE ou articles' : 'Pick BOQ or items'}
            </span>
            <span aria-hidden>→</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-off-white px-2.5 py-1 dark:bg-white/10">
              <span className="flex size-4 items-center justify-center rounded-full bg-brand-mid-grey/30 text-[10px] font-bold">2</span>
              {fr ? 'Offre 3 prix (48h)' : 'Compare 3-tier offer'}
            </span>
            <span aria-hidden>→</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-off-white px-2.5 py-1 dark:bg-white/10">
              <span className="flex size-4 items-center justify-center rounded-full bg-brand-mid-grey/30 text-[10px] font-bold">3</span>
              {fr ? 'Livraison vérifiée' : 'Verified delivery'}
            </span>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-brand-border-grey bg-white p-1 dark:border-white/15 dark:bg-[#1a1a1a]">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={cn(
              'min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors',
              tab === 'new'
                ? 'bg-brand-green text-white'
                : 'text-brand-mid-grey hover:text-brand-near-black dark:text-white/70',
            )}
          >
            {fr ? 'Nouvelle demande' : 'New Request'}
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={cn(
              'min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors',
              tab === 'requests'
                ? 'bg-brand-green text-white'
                : 'text-brand-mid-grey hover:text-brand-near-black dark:text-white/70',
            )}
          >
            {fr ? 'Mes demandes' : 'My Requests'}{' '}
            <span className="ml-1 rounded-full bg-black/10 px-1.5 py-0.5 text-xs dark:bg-white/15">
              {requests.length}
            </span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-brand-green" />
        </div>
      ) : tab === 'requests' ? (
        <div className="mt-6 space-y-3">
          {requests.length === 0 ? (
            <div className="rounded-2xl border border-brand-border-grey bg-white p-10 text-center dark:border-white/10 dark:bg-[#1a1a1a]">
              <Package className="mx-auto size-9 text-brand-mid-grey/60" />
              <p className="mt-3 text-base font-semibold text-brand-near-black dark:text-white">
                {fr ? 'Aucune demande de matériaux pour le moment' : 'No material requests yet'}
              </p>
              <p className="mt-1 text-sm text-brand-mid-grey">
                {fr ? 'Commencez avec votre DQE ou le catalogue.' : 'Start with your BOQ or pick items below.'}
              </p>
              <button
                type="button"
                onClick={() => setTab('new')}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-green px-5 text-sm font-semibold text-white hover:opacity-95"
              >
                <Plus className="size-4" />
                {fr ? 'Créer une demande' : 'Start a Request'}
              </button>
            </div>
          ) : (
            requests.map(req => {
              const meta = STATUS_META[req.status] ?? {
                en: req.status,
                fr: req.status,
                cls: 'bg-slate-100 text-slate-700',
              };
              return (
                <Link
                  key={req.id}
                  to={`${detailBasePath}/${req.id}`}
                  className="flex flex-col gap-3 rounded-2xl border border-brand-border-grey bg-white p-4 transition-colors hover:border-brand-green/40 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#1a1a1a]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-green dark:text-emerald-300">
                        {req.request_number}
                      </span>
                      <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', meta.cls)}>
                        {fr ? meta.fr : meta.en}
                      </span>
                      {req.boq_reference_mode === 'project_boq_only' && (
                        <span className="rounded-full bg-brand-green/10 px-2 py-0.5 text-[11px] font-medium text-brand-green dark:text-emerald-300">
                          {fr ? 'Lié au DQE du projet' : 'Linked Project BOQ'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-brand-near-black dark:text-white">
                      {req.city} · {req.delivery_address || (fr ? 'Chantier principal' : 'Project Site')}
                    </p>
                    <p className="mt-0.5 text-xs text-brand-mid-grey">
                      {req.itemCount > 0
                        ? `${req.itemCount} ${fr ? 'lignes' : 'items'}`
                        : req.boq_file_name || (fr ? 'DQE attaché' : 'Attached BOQ')}{' '}
                      · {new Date(req.created_at).toLocaleDateString()}
                    </p>
                    <div className="mt-2.5">
                      <OrderProgressStrip status={req.status} role={role} fr={fr} compact />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    {req.latestQuote ? (
                      <div className="text-right">
                        <p className="text-xs text-brand-mid-grey">
                          {fr ? 'Offre Groundwork' : 'Groundwork Offer'}
                        </p>
                        <p className="font-mono text-sm font-bold text-brand-near-black dark:text-white">
                          {formatXaf(Number(req.latestQuote.buyer_total_xaf))}
                        </p>
                        {Number(req.latestQuote.buyer_savings_share_xaf) > 0 && (
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            {fr ? 'Économie' : 'You save'}{' '}
                            {formatXaf(Number(req.latestQuote.buyer_savings_share_xaf))}
                          </p>
                        )}
                      </div>
                    ) : null}
                    <ArrowRight className="size-4 shrink-0 text-brand-mid-grey" />
                  </div>
                </Link>
              );
            })
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmitRequest} className="mt-6 space-y-6">
          {/* 1. Project & Stage Selector */}
          <section className="rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold uppercase tracking-wider text-brand-mid-grey">
              {fr ? '1. Projet et étape de livraison' : '1. Project & Construction Stage'}
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Projet Groundwork' : 'Groundwork Project'}
                </span>
                <select
                  value={selectedProjectId}
                  onChange={e => handleProjectChange(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-white px-3 text-base text-brand-near-black dark:border-white/15 dark:bg-[#141414] dark:text-white"
                >
                  <option value="">{fr ? 'Demande sans projet lié' : 'Standalone site request'}</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.city})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Étape concernée' : 'Target Build Stage'}
                </span>
                <select
                  value={selectedStageId}
                  onChange={e => setSelectedStageId(e.target.value)}
                  disabled={!activeProject || activeProject.stages.length === 0}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-white px-3 text-base text-brand-near-black disabled:opacity-50 dark:border-white/15 dark:bg-[#141414] dark:text-white"
                >
                  <option value="">{fr ? 'Toutes étapes / Général' : 'General / Next Active Stage'}</option>
                  {(activeProject?.stages ?? []).map(st => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* 2. AUTO-LINKED PROJECT VAULT BOQ / TAKE-OFF HERO BANNER (ZERO RE-UPLOAD!) */}
          {(hasVaultBoq || hasTakeoff) && activeProject && (
            <section className="rounded-2xl border-2 border-brand-green/35 bg-gradient-to-br from-brand-green/[0.06] via-white to-amber-50/40 p-5 dark:border-emerald-500/40 dark:from-emerald-950/40 dark:via-[#1a1a1a] dark:to-[#1a1a1a]">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    <Sparkles className="size-3" />
                    {fr ? 'DQE déjà prêt · 0 envoi requis' : 'BOQ Ready · No Re-Upload'}
                  </span>
                  <h2 className="text-lg font-bold text-brand-near-black dark:text-white">
                    {activeProject.name}
                  </h2>
                  <p className="text-xs font-medium text-brand-mid-grey dark:text-white/70">
                    {fr ? 'Demandez un devis en 1 clic depuis votre fichier.' : 'Skip typing — request quotes in 1 tap from your project file.'}
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap lg:shrink-0">
                  {hasVaultBoq && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleOneTapBoqRequest}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-brand-green px-4 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                    >
                      {submitting ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
                      {fr ? 'Utiliser mon DQE existant (1 clic)' : '1-Tap Request from Attached BOQ'}
                    </button>
                  )}
                  {hasTakeoff && (
                    <button
                      type="button"
                      onClick={prefillFromTakeoff}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-brand-green bg-white px-4 text-sm font-bold text-brand-green hover:bg-brand-green/5 dark:bg-transparent dark:text-emerald-300"
                    >
                      <FileSpreadsheet className="size-4" />
                      {fr ? 'Pré-remplir depuis le Métré' : 'Pre-fill from Project Take-Off'}
                    </button>
                  )}
                </div>
              </div>

              {hasVaultBoq && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-brand-green/15 pt-3">
                  <span className="text-xs font-semibold text-brand-mid-grey">
                    {fr ? 'Fichier lié :' : 'Linked Vault File:'}
                  </span>
                  {activeProject.boqDocuments.slice(0, 4).map(doc => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className={cn(
                        'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
                        selectedDocId === doc.id
                          ? 'border-brand-green bg-brand-green/10 text-brand-green dark:text-emerald-300'
                          : 'border-brand-border-grey bg-white text-brand-mid-grey dark:border-white/15 dark:bg-[#141414]',
                      )}
                    >
                      <CheckCircle2 className="size-3.5" />
                      <span className="max-w-[200px] truncate">{doc.file_name}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3. Guided Cameroon Material Showroom */}
          <section className="rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-brand-mid-grey">
                  {fr ? '2. Choisir les matériaux' : '2. Pick Materials'}
                </h2>
                <p className="mt-0.5 text-xs text-brand-mid-grey">
                  {fr ? 'Appuyez sur + pour ajouter.' : 'Tap + to add · Market ref shown.'}
                </p>
              </div>

              {/* Quick standalone BOQ upload fallback */}
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-brand-border-grey px-3.5 text-xs font-semibold text-brand-near-black hover:bg-brand-off-white dark:border-white/15 dark:text-white dark:hover:bg-white/5">
                {uploadingBoq ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                <span>
                  {uploadedBoq
                    ? uploadedBoq.name
                    : fr
                      ? 'Importer un nouveau DQE (PDF/Excel)'
                      : 'Upload New BOQ (PDF/Excel)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.xlsx,.xls,.csv,image/*"
                  className="hidden"
                  onChange={e => void handleBoqFileUpload(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {/* Category filter chips (horizontal scroll on mobile) */}
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
              {(['all', 'cement', 'rebar', 'aggregates', 'blocks', 'roofing'] as const).map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    'min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-semibold capitalize transition-colors',
                    categoryFilter === cat
                      ? 'bg-brand-green text-white'
                      : 'bg-brand-off-white text-brand-mid-grey hover:text-brand-near-black dark:bg-white/10 dark:text-white/70',
                  )}
                >
                  {cat === 'all' ? (fr ? 'Tout' : 'All Materials') : cat}
                </button>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between text-[11px] font-semibold text-brand-mid-grey sm:hidden">
              <span>{fr ? 'Glissez horizontalement pour parcourir →' : 'Swipe left/right to browse →'}</span>
              <span>{filteredCatalog.length} {fr ? 'articles' : 'items'}</span>
            </div>

            {/* Material cards: horizontal swipe carousel on mobile, grid on tablet/desktop */}
            <div className="mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:mt-4 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-3">
              {filteredCatalog.map(item => {
                const bench = benchmarkUnitPriceForCity(item, city);
                const inList = lines.some(l => l.key === item.id);
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'flex w-[256px] shrink-0 snap-start flex-col justify-between rounded-xl border p-3.5 transition-colors sm:w-auto',
                      inList
                        ? 'border-brand-green bg-brand-green/[0.04] dark:border-emerald-500/60'
                        : 'border-brand-border-grey bg-brand-off-white/40 dark:border-white/10 dark:bg-[#141414]',
                    )}
                  >
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-brand-mid-grey">
                        {item.stageHint}
                      </span>
                      <p className="mt-1 text-sm font-bold text-brand-near-black dark:text-white">
                        {fr ? item.nameFr : item.nameEn}
                      </p>
                      <p className="mt-0.5 text-xs text-brand-mid-grey">{item.preferredSpec}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-brand-border-grey/60 pt-2.5 dark:border-white/10">
                      <div>
                        <p className="text-[10px] uppercase text-brand-mid-grey">
                          {fr ? 'Réf. marché' : 'Market Ref.'}
                        </p>
                        <p className="font-mono text-xs font-bold text-brand-near-black dark:text-white">
                          ~{formatXaf(bench)} / {item.unit}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addCatalogItem(item)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-brand-green px-3 text-xs font-bold text-white hover:opacity-95"
                      >
                        <Plus className="size-3.5" />
                        +{item.defaultQty}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Selected Request Basket */}
          {lines.length > 0 && (
            <section className="rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-brand-mid-grey">
                  <ClipboardList className="size-4 text-brand-green" />
                  {fr ? `Liste de matériaux (${lines.length})` : `Selected Material Lines (${lines.length})`}
                </h2>
                <span className="font-mono text-sm font-bold text-brand-near-black dark:text-white">
                  {fr ? 'Réf. marché est. :' : 'Est. Market Ref:'} ~{formatXaf(indicativeTotalXaf)}
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {lines.map((line, idx) => (
                  <div
                    key={line.key}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-brand-border-grey/80 p-3 sm:grid-cols-12 sm:items-center dark:border-white/10"
                  >
                    <div className="sm:col-span-5">
                      <p className="text-sm font-semibold text-brand-near-black dark:text-white">
                        {line.item_name}
                      </p>
                      <input
                        type="text"
                        value={line.preferred_spec}
                        onChange={e =>
                          setLines(prev =>
                            prev.map((l, i) => (i === idx ? { ...l, preferred_spec: e.target.value } : l)),
                          )
                        }
                        placeholder={fr ? 'Marque / dosage souhaité' : 'Preferred brand / grade'}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-brand-border-grey bg-transparent px-2.5 text-sm dark:border-white/15"
                      />
                    </div>
                    <div className="flex items-center gap-2 sm:col-span-4">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={line.quantity}
                        onChange={e =>
                          setLines(prev =>
                            prev.map((l, i) =>
                              i === idx ? { ...l, quantity: Math.max(1, Number(e.target.value) || 1) } : l,
                            ),
                          )
                        }
                        className="min-h-[42px] w-24 rounded-lg border border-brand-border-grey bg-transparent px-2.5 font-mono text-base font-bold dark:border-white/15"
                      />
                      <span className="text-xs font-semibold text-brand-mid-grey">{line.unit}</span>
                    </div>
                    <div className="flex items-center justify-between sm:col-span-3 sm:justify-end sm:gap-3">
                      <span className="font-mono text-xs font-semibold text-brand-mid-grey">
                        ~{formatXaf(line.quantity * line.indicative_unit_xaf)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove item"
                        className="flex size-10 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 5. Delivery Site & Submit */}
          <section className="rounded-2xl border border-brand-border-grey bg-white p-5 dark:border-white/10 dark:bg-[#1a1a1a]">
            <h2 className="text-sm font-bold uppercase tracking-wider text-brand-mid-grey">
              {fr ? '3. Coordonnées du chantier' : '3. Site Delivery Details'}
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Ville' : 'City'}
                </span>
                <select
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-white px-3 text-base dark:border-white/15 dark:bg-[#141414]"
                >
                  {CAMEROON_CITIES.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Date de livraison souhaitée' : 'Target Delivery Date'}
                </span>
                <input
                  type="date"
                  value={targetDate}
                  onChange={e => setTargetDate(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-transparent px-3 text-base dark:border-white/15"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Adresse / quartier exact du chantier' : 'Exact Site Address / Access Notes'}
                </span>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={e => setDeliveryAddress(e.target.value)}
                  placeholder={fr ? 'ex. Logpom, 200m après le carrefour Bassong' : 'e.g. Logpom, 200m past Carrefour Bassong'}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-transparent px-3 text-base dark:border-white/15"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Contact sur site (chef chantier)' : 'Site Contact Name'}
                </span>
                <input
                  type="text"
                  value={siteContactName}
                  onChange={e => setSiteContactName(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-transparent px-3 text-base dark:border-white/15"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Téléphone / WhatsApp sur site' : 'Site Phone / WhatsApp'}
                </span>
                <input
                  type="tel"
                  value={siteContactPhone}
                  onChange={e => setSiteContactPhone(e.target.value)}
                  placeholder="+237 6XX XXX XXX"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-brand-border-grey bg-transparent px-3 text-base dark:border-white/15"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold text-brand-near-black dark:text-white/80">
                  {fr ? 'Notes pour l’équipe achats (optionnel)' : 'Notes for Procurement Ops (optional)'}
                </span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-brand-border-grey bg-transparent p-3 text-base dark:border-white/15"
                />
              </label>
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-3 border-t border-brand-border-grey pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
              <p className="text-xs font-semibold text-brand-mid-grey">
                {fr ? 'Devis gratuit · Aucun paiement maintenant' : 'Free quote · No payment now'}
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-brand-green px-6 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                {fr ? 'Envoyer la demande de devis' : 'Submit Material Request'}
              </button>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
