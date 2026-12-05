import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Loader2, ExternalLink, Search, UserPlus, Trash2, Plus, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { ownerLookup } from '@/lib/supabase/admin-users';
import { deleteProjectAsAdmin } from '@/lib/supabase/admin-projects';
import { AssignVerifierModal } from '@/components/admin/team/AssignVerifierModal';
import { isMissingTable } from '@/lib/errors';
import { ConfirmDelete } from '@/components/ui/ConfirmDelete';
import { errorMessage } from '@/lib/errors';
import { useDomainLabels } from '@/lib/domain-labels';
import { projectHealth, type ActivityStamps, type HealthBand } from '@/lib/admin/health';
import { matchesStatusFilter, parseHealthFilter, parseStatusFilter } from '@/lib/admin/project-filters';
import { FilterTiles, tileCounts, applyTile, type TileSpec } from '@/components/admin/FilterTiles';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { fetchBusinessStatuses, type BusinessStatus } from '@/lib/supabase/admin-project-status';
import { workspaceHref } from '@/lib/admin/workspace-params';
import { FilterBanner } from '@/components/admin/FilterBanner';
import { useLanguage, useT, type TKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { matchesCalendarRange,matchesProjectOrigin } from '@/lib/admin/communication-filters';

interface AdminProject {
  id: string;
  name: string;
  ownerEmail: string;
  ownerName: string;
  /** Comma-joined roles, so the list says WHAT the owner is, not only who. */
  ownerRoles: string;
  ownerId:string;
  workflowOrigin:string|null;
  tier: string;
  status: string;
  currentStage: number;
  country: string;
  city: string | null;
  createdAt: string;
  /**
   * The derived band, from `projectHealth()` — the SAME call the Overview counts with,
   * so "at risk" cannot mean two things. Null until the health inputs are loaded, which
   * only happens when a `health` filter asks for them.
   */
  health: HealthBand | null;
  /** Lightweight privacy-safe presence flags from project_documents (no file contents exposed). */
  hasFloorPlan: boolean;
  hasBoq: boolean;
}

/** Filter labels, in the admin's own words. Health bands reuse the Overview's wording. */
const HEALTH_LABEL: Record<HealthBand, TKey> = {
  at_risk:   'admin.healthCard.atRisk',
  attention: 'admin.healthCard.attention',
  on_track:  'admin.healthCard.onTrack',
  planning:  'admin.healthCard.planning',
  done:      'admin.healthCard.completed',
  archived:  'admin.filter.archived',
};

/** Tier values that hold a free-plan slot. `starter` is the pre-008 name. */
function isFreeTier(tier: string): boolean {
  return tier === 'self_verify' || tier === 'starter';
}

const STATUS_STYLES: Record<string, string> = {
  active:    'bg-state-complete/10 text-state-complete',
  on_hold:   'bg-state-held/10 text-state-held',
  completed: 'bg-brand-light-grey text-brand-mid-grey',
  archived:  'bg-brand-light-grey text-brand-muted-grey',
};

/** Health is a derived band; its colour is a status accent, never decoration. */
const HEALTH_TONE: Record<HealthBand, string> = {
  at_risk:   'text-state-alert',
  attention: 'text-state-held',
  on_track:  'text-state-complete',
  planning:  'text-brand-mid-grey',
  done:      'text-state-complete',
  archived:  'text-brand-muted-grey',
};

const FIELD = 'rounded-xl border border-brand-border-grey bg-white px-3 py-2 text-sm text-brand-near-black outline-none focus:ring-2 focus:ring-brand-near-black/15 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white';
const ICON_BTN = 'inline-flex size-8 items-center justify-center rounded-lg border border-brand-border-grey bg-white text-brand-mid-grey transition-colors hover:border-brand-near-black hover:text-brand-near-black dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:hover:border-white/40 dark:hover:text-white';

export default function AdminProjects() {
  const t = useT();
  const { lang } = useLanguage();
  const labels = useDomainLabels();
  const [assignTarget, setAssignTarget] = useState<AdminProject | null>(null);
  const [assignEmail,  setAssignEmail]  = useState('');
  const [assigning,    setAssigning]    = useState(false);
  const [assignError,  setAssignError]  = useState<string | null>(null);
  const [assignDone,   setAssignDone]   = useState<string | null>(null);

  /**
   * Puts a contractor on a client's project.
   *
   * Goes through the admin_assign_contractor RPC rather than writing the table
   * directly: contractor_invites is scoped to the project owner by RLS, and an
   * admin is not the owner. The RPC re-checks is_admin() server-side and writes an
   * audit row, so this cannot be driven from the console by a signed-in client.
   */
  async function handleAssign() {
    if (!assignTarget || !assignEmail.trim()) return;
    setAssigning(true);
    setAssignError(null);
    const { error } = await supabase.rpc('admin_assign_contractor', {
      p_project_id: assignTarget.id,
      p_email: assignEmail.trim(),
    });
    setAssigning(false);
    if (error) { setAssignError(error.message); return; }
    setAssignDone(`${assignEmail.trim()} → ${assignTarget.name}`);
    setAssignTarget(null);
  }
  const [projects, setProjects] = useState<AdminProject[]>([]);
  /** Which tile is pressed. Null is every project. */
  const [tile, setTile] = useState<string | null>(null);
  /** general | qualified | verified per project (169). Empty until — and unless — that
   *  migration is applied, which is why the tiles built on it are conditional. */
  const [business, setBusiness] = useState<Map<string, BusinessStatus>>(new Map());
  const [loading, setLoading]   = useState(true);
  const [loadError,setLoadError]=useState(false);

  // ── Filters, from the URL ─────────────────────────────────────────────────────────
  // The Overview links here with the metric's own condition attached; the search box and
  // the filters share one source of truth so a link, a typed URL and a bookmark all
  // produce the same list.
  const [params, setParams] = useSearchParams();
  const query        = params.get('q') ?? '';
  const statusFilter = parseStatusFilter(params.get('status'));
  const healthFilter = parseHealthFilter(params.get('health'));
  const createdFrom=params.get('from')??'',createdThrough=params.get('through')??'';
  const originFilter=params.get('origin')??'',ownerFilter=params.get('owner')??'';
  const setBasicFilter=(key:string,value:string)=>{const next=new URLSearchParams(params);if(value)next.set(key,value);else next.delete(key);setParams(next,{replace:true});};

  const setQuery = (next: string) => {
    const p = new URLSearchParams(params);
    if (next) p.set('q', next); else p.delete('q');
    setParams(p, { replace: true });
  };
  const clearFilters = () => {
    const p = new URLSearchParams(params);
    for(const key of ['status','health','from','through','origin','owner','q'])p.delete(key);
    setTile(null);
    setParams(p, { replace: true });
  };

  // ── Verifier assignment (086) ──
  const [verTarget,     setVerTarget]     = useState<AdminProject | null>(null);
  const [verNotice,     setVerNotice]     = useState<string | null>(null);
  // False once a call has told us 086 is not applied; the action then hides itself.
  const [verAvailable,  setVerAvailable]  = useState(true);

  const [delTarget, setDelTarget] = useState<AdminProject | null>(null);
  const [deleting,  setDeleting]  = useState(false);
  const [delError,  setDelError]  = useState<string | null>(null);
  const [delNotice, setDelNotice] = useState<string | null>(null);

  /**
   * Delete one project. The only route to it — owners lost DELETE in migration 053, and
   * the only other thing that destroys a project is deleting the whole account.
   *
   * Storage is cleaned up inside `deleteProjectAsAdmin`, after the row is gone. A file
   * it could not remove is reported rather than swallowed: the project really is
   * deleted, and pretending the cleanup was complete would send someone looking for
   * bytes that are still being billed.
   */
  async function handleDelete() {
    if (!delTarget) return;
    setDeleting(true); setDelError(null);
    try {
      const summary = await deleteProjectAsAdmin(delTarget.id);
      setProjects(prev => prev.filter(p => p.id !== delTarget.id));
      setDelNotice(summary.filesOrphaned > 0
        ? t('admin.del.projectOrphaned', { name: summary.name, count: summary.filesOrphaned })
        : t('admin.del.projectDeleted', {
            name:      summary.name,
            stages:    summary.stages,
            documents: summary.documents,
            messages:  summary.messages,
            files:     summary.filesRemoved,
          }));
      setDelTarget(null);
    } catch (err) {
      // The guards live in the database, so its messages are the authoritative ones.
      const msg = errorMessage(err, '');
      setDelError(
        msg.includes('not_found') ? t('admin.del.projectNotFound')
        : t('admin.del.failed'),
      );
    } finally {
      setDeleting(false);
    }
  }

  // Its own read, behind its own migration: a database without 169 must still show the
  // project list. An empty map hides the business tiles rather than failing the page.
  useEffect(() => {
    let alive = true;
    void fetchBusinessStatuses().then(m => { if (alive) setBusiness(m); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    async function load() {
      try {
        // `profiles!inner(...)` used to be embedded here. PostgREST cannot infer that
        // relationship — projects.user_id references auth.users, not profiles — so the
        // request 400'd and this page always read "0 total". Owners are resolved
        // separately now, which also keeps a project visible when its owner has no
        // profile row (the `!inner` would have dropped it even if the join worked).
        // Health is derived, never stored, so filtering by it means computing it — which
        // needs the stage rows and the activity stamps. Both are loaded here rather than
        // only when `?health=` is present: the column is worth showing either way, and
        // two extra reads over a fleet this size cost less than a filter that is
        // sometimes available and sometimes not.
        const [{ data,error }, owners, stagesRes, activityRes, docsRes] = await Promise.all([
          supabase
            .from('projects')
            .select('id, name, user_id, tier, status, current_stage, country, city, created_at, tracking_started_at, updated_at, workflow_origin')
            .order('created_at', { ascending: false }),
          ownerLookup(),
          supabase.from('project_stages')
            .select('project_id, stage_number, name, stage_key, status, payment_status, planned_end, completed_at'),
          supabase.rpc('admin_project_activity'),
          // Privacy-safe qualification presence check: only project_id + category, never file contents.
          supabase.from('project_documents').select('project_id, category'),
        ]);

        if(error)throw error;
        const docsBy = new Map<string, { hasFloorPlan: boolean; hasBoq: boolean }>();
        if (!docsRes.error) {
          for (const row of (docsRes.data ?? []) as { project_id: string | null; category: string | null }[]) {
            if (!row.project_id) continue;
            const entry = docsBy.get(row.project_id) ?? { hasFloorPlan: false, hasBoq: false };
            if (row.category === 'floor_plan') entry.hasFloorPlan = true;
            if (row.category === 'boq') entry.hasBoq = true;
            docsBy.set(row.project_id, entry);
          }
        }
        const stagesBy = new Map<string, Record<string, unknown>[]>();
        for (const row of (stagesRes.data ?? []) as Record<string, unknown>[]) {
          const id = row.project_id as string;
          stagesBy.set(id, [...(stagesBy.get(id) ?? []), row]);
        }
        // Fail-soft, exactly as the Overview is: without 084 the stamps are empty and
        // `projectHealth` leans on `updated_at`. It never guesses.
        const stampsBy = new Map<string, ActivityStamps>();
        if (!activityRes.error) {
          for (const r of (activityRes.data ?? []) as Record<string, unknown>[]) {
            stampsBy.set(r.project_id as string, {
              lastEvidenceAt: (r.last_evidence_at as string | null) ?? null,
              lastReviewAt:   (r.last_review_at   as string | null) ?? null,
              lastMessageAt:  (r.last_message_at  as string | null) ?? null,
              lastAuditAt:    (r.last_audit_at    as string | null) ?? null,
            });
          }
        }
        const now = new Date();

        setProjects((data ?? []).map((p: Record<string, unknown>) => {
          const profile = owners.get(p.user_id as string);
          return {
            id:           p.id as string,
            name:         p.name as string,
            ownerEmail:   profile?.email ?? '',
            ownerName:    profile?.name ?? '',
            ownerRoles:   profile?.roles ?? '',
            ownerId:p.user_id as string,workflowOrigin:(p.workflow_origin as string|null)??null,
            tier:         p.tier as string,
            status:       p.status as string,
            currentStage: p.current_stage as number,
            country:      p.country as string,
            city:         (p.city as string | null) ?? null,
            createdAt:    p.created_at as string,
            health: projectHealth(
              p as unknown as Parameters<typeof projectHealth>[0],
              (stagesBy.get(p.id as string) ?? []) as unknown as Parameters<typeof projectHealth>[1],
              stampsBy.get(p.id as string) ?? {},
              now,
            ).band,
            hasFloorPlan: docsBy.get(p.id as string)?.hasFloorPlan ?? false,
            hasBoq: docsBy.get(p.id as string)?.hasBoq ?? false,
          };
        }));
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  // Filters compose: the URL's condition first, then whatever is typed in the box.
  /**
   * The tiles above the table.
   *
   * Lifecycle first — what an admin asks for most — then the business statuses Philip
   * specified: "total projects, qualified projects, verified projects". Those three
   * only appear once 169 is applied, because a tile reading 0 for every project would
   * say something false about the fleet rather than nothing about the migration.
   *
   * Every count is a set of rows in this table, so pressing a tile that says 12 always
   * produces 12 rows.
   */
  const tiles = useMemo<TileSpec<AdminProject>[]>(() => {
    const base: TileSpec<AdminProject>[] = [
      { key: 'all',       label: t('admin.tiles.all'),       match: () => true },
      { key: 'active',    label: t('admin.tiles.active'),    match: p => p.status === 'active' },
      { key: 'onHold',    label: t('admin.tiles.onHold'),    match: p => p.status === 'on_hold', tone: 'warn' },
      { key: 'completed', label: t('admin.tiles.completed'), match: p => p.status === 'completed', tone: 'good' },
    ];
    if (business.size === 0) return base;
    return [
      ...base,
      { key: 'qualified', label: t('admin.tiles.qualified'), tone: 'good',
        match: p => business.get(p.id) === 'qualified' },
      { key: 'verified',  label: t('admin.tiles.verified'),  tone: 'good',
        match: p => business.get(p.id) === 'verified' },
      { key: 'general',   label: t('admin.tiles.general'),
        match: p => (business.get(p.id) ?? 'general') === 'general' },
      { key: 'archived',  label: t('admin.tiles.archived'),
        match: p => p.status === 'archived' },
    ];
  }, [t, business]);

  const counts = useMemo(() => tileCounts(tiles, projects), [tiles, projects]);

  const inFilter = useMemo(
    () => applyTile(tiles, projects, tile).filter(p =>
      (!statusFilter || matchesStatusFilter(p.status, statusFilter)) &&
      (!healthFilter || p.health === healthFilter)&&matchesCalendarRange(p.createdAt,createdFrom,createdThrough)
       &&matchesProjectOrigin(p.workflowOrigin,originFilter)&&(!ownerFilter||p.ownerId===ownerFilter)),
    [tiles, tile, projects, statusFilter, healthFilter,createdFrom,createdThrough,originFilter,ownerFilter],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return inFilter;
    return inFilter.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.ownerEmail.toLowerCase().includes(q) ||
      p.ownerName.toLowerCase().includes(q));
  }, [inFilter, query]);

  const filterLabel = healthFilter
    ? t(HEALTH_LABEL[healthFilter])
    : statusFilter
      ? t(`admin.filter.status.${statusFilter}` as TKey)
      : '';

  /** The four actions, identical on a table row and on a phone card. */
  const rowActions = (p: AdminProject) => (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => { setAssignTarget(p); setAssignEmail(''); setAssignError(null); }}
        className={ICON_BTN}
        title={t('admin.assignContractor')}
        aria-label={`${t('admin.assignContractor')} ${p.name}`}
      >
        <UserPlus className="size-4" />
      </button>
      {verAvailable && (
        <button
          type="button"
          onClick={() => setVerTarget(p)}
          className={ICON_BTN}
          title={t('admin.verifier.assign')}
          aria-label={`${t('admin.verifier.assign')} ${p.name}`}
        >
          <ShieldCheck className="size-4" />
        </button>
      )}
      <Link
        to={`/projects/${p.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className={ICON_BTN}
        title={t('admin.viewProject')}
        aria-label={`${t('admin.viewProject')} ${p.name}`}
      >
        <ExternalLink className="size-4" />
      </Link>
      <button
        type="button"
        onClick={() => { setDelTarget(p); setDelError(null); }}
        className={cn(ICON_BTN, 'text-state-alert hover:border-state-alert hover:text-state-alert dark:hover:border-state-alert dark:hover:text-state-alert')}
        title={t('admin.del.deleteProject')}
        aria-label={`${t('admin.del.deleteProject')} ${p.name}`}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
  const statusPill = (p: AdminProject) => (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_STYLES[p.status] ?? 'bg-brand-light-grey text-brand-mid-grey')}>
      {t(`admin.filter.status.${p.status}` as TKey) || p.status.replace('_', ' ')}
    </span>
  );
  const healthMark = (p: AdminProject) => p.health ? (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', HEALTH_TONE[p.health])}>
      <span aria-hidden className="size-2 rounded-full bg-current" />
      {t(HEALTH_LABEL[p.health])}
    </span>
  ) : <span className="text-xs text-brand-muted-grey">—</span>;
  const stageMeter = (p: AdminProject) => (
    <div className="min-w-[7rem]">
      <span className="text-xs font-semibold tabular-nums text-brand-near-black dark:text-white">{p.currentStage} / 10</span>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-brand-light-grey">
        <div className="h-full rounded-full bg-brand-green dark:bg-state-complete" style={{ width: `${Math.min(100, Math.max(0, (p.currentStage / 10) * 100))}%` }} />
      </div>
    </div>
  );
  const created = (p: AdminProject) =>
    new Date(p.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const emptyText = t('admin.noProjectsMatch', { query: query || filterLabel });

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-brand-near-black dark:text-white sm:text-[28px]">{t('admin.allProjects')}</h1>
          {!loadError&&<p className="mt-1 text-sm text-brand-mid-grey">{t('admin.filter.total', { n: projects.length })}</p>}
        </div>
        <Link
          to="/admin/projects/new"
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-green-hover"
        >
          <Plus className="size-4" /> {t('admin.newProject.button')}
        </Link>
      </div>

      {loadError&&<p role="alert" className="mb-4 text-sm text-state-alert">{t('communications.filters.projectLoadFailed')}</p>}

      {/* One filter bar: search first, because it is what an admin reaches for. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-brand-mid-grey" />
          <input
            type="text"
            placeholder={t('admin.searchProjects')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            className={cn(FIELD, 'w-full pl-9')}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-brand-mid-grey">{t('communications.filters.createdFrom')}<input type="date" value={createdFrom} onChange={event=>setBasicFilter('from',event.target.value)} className={FIELD}/></label>
        <label className="flex items-center gap-2 text-xs text-brand-mid-grey">{t('communications.filters.createdThrough')}<input type="date" value={createdThrough} onChange={event=>setBasicFilter('through',event.target.value)} className={FIELD}/></label>
        <select aria-label={t('communications.filters.origin')} value={originFilter} onChange={event=>setBasicFilter('origin',event.target.value)} className={FIELD}><option value="">{t('communications.filters.allOrigins')}</option><option value="client">{t('communications.filters.clientOrigin')}</option><option value="contractor">{t('communications.filters.contractorOrigin')}</option></select>
        <select aria-label={t('communications.owner')} value={ownerFilter} onChange={event=>setBasicFilter('owner',event.target.value)} className={cn(FIELD, 'max-w-[14rem]')}><option value="">{t('communications.filters.allOwners')}</option>{[...new Map(projects.map(project=>[project.ownerId,project])).values()].map(project=><option key={project.ownerId} value={project.ownerId}>{project.ownerName||project.ownerEmail||project.ownerId}</option>)}</select>
        <button type="button" onClick={clearFilters} className="px-2 py-2 text-sm font-semibold text-brand-green underline-offset-2 hover:underline dark:text-state-complete">{t('communications.filters.clear')}</button>
      </div>

      {!loading&&!loadError && (
        <FilterTiles tiles={tiles} counts={counts} active={tile} onPick={setTile}
                     label={t('admin.allProjects')} />
      )}

      {filterLabel && !loading && (
        <FilterBanner label={filterLabel} shown={inFilter.length} total={projects.length} onClear={clearFilters} />
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-brand-mid-grey">
          <Loader2 className="size-4 animate-spin" /> {t('common.loading')}
        </div>
      ) : (
        <>
          {/* Phone: one card per project, the same facts and the same four actions. */}
          <ul className="space-y-2.5 md:hidden">
            {filtered.map(p => (
              <li key={p.id} className="rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={workspaceHref(p.id)} className="block truncate font-bold text-brand-near-black underline-offset-2 hover:underline dark:text-white">{p.name}</Link>
                    <p className="mt-0.5 truncate text-xs text-brand-mid-grey">{[p.ownerName || p.ownerEmail, p.city].filter(Boolean).join(' · ')}</p>
                    {(p.hasFloorPlan || p.hasBoq) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.hasFloorPlan && (
                          <span data-doc-badge="floor_plan" className="rounded-full border border-brand-green/25 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-green dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                            {lang === 'fr' ? 'Plan ✓' : 'Floor Plan ✓'}
                          </span>
                        )}
                        {p.hasBoq && (
                          <span data-doc-badge="boq" className="rounded-full border border-brand-green/25 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-green dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                            {lang === 'fr' ? 'DQE ✓' : 'BOQ ✓'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {statusPill(p)}
                </div>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div className="space-y-1.5">
                    {healthMark(p)}
                    {stageMeter(p)}
                  </div>
                  {rowActions(p)}
                </div>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="rounded-2xl border border-brand-border-grey bg-white px-4 py-8 text-center text-sm text-brand-mid-grey dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">{emptyText}</li>
            )}
          </ul>

          <div className="hidden overflow-x-auto rounded-2xl border border-brand-border-grey bg-white md:block dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
            <table className="w-full text-sm">
              <thead className="border-b border-brand-border-grey bg-brand-off-white dark:border-[#2c2c2c]">
                <tr>
                  {(['project', 'owner', 'plan', 'status', 'health', 'stage', 'created', 'actions'] as const).map(h => (
                    <th key={h} className={cn('px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-brand-mid-grey', h === 'actions' && 'text-right')}>
                      {t(`admin.projectsTable.${h}` as TKey)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border-grey dark:divide-[#2c2c2c]">
                {filtered.map(p => (
                  <tr key={p.id} className="transition-colors hover:bg-brand-off-white dark:hover:bg-[#252525]">
                    <td className="max-w-[240px] px-4 py-3">
                      <Link to={workspaceHref(p.id)} className="block truncate font-bold text-brand-near-black underline-offset-2 hover:underline dark:text-white">{p.name}</Link>
                      {p.city && <span className="block truncate text-xs text-brand-mid-grey">{p.city}</span>}
                      {(p.hasFloorPlan || p.hasBoq) && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {p.hasFloorPlan && (
                            <span data-doc-badge="floor_plan" className="rounded-full border border-brand-green/25 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-green dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                              {lang === 'fr' ? 'Plan ✓' : 'Floor Plan ✓'}
                            </span>
                          )}
                          {p.hasBoq && (
                            <span data-doc-badge="boq" className="rounded-full border border-brand-green/25 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-green dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                              {lang === 'fr' ? 'DQE ✓' : 'BOQ ✓'}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[200px] px-4 py-3 text-brand-near-black dark:text-white">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span title={p.ownerEmail} className="truncate">{p.ownerName || p.ownerEmail}</span>
                        {/* What the owner IS. A contractor who built for themselves owns
                            their project, and without this the column could not say so. */}
                        <RoleBadge roles={p.ownerRoles} />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-brand-near-black dark:text-white">{labels.tier(p.tier)}</td>
                    <td className="px-4 py-3">{statusPill(p)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{healthMark(p)}</td>
                    <td className="px-4 py-3">{stageMeter(p)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-brand-mid-grey">{created(p)}</td>
                    <td className="px-4 py-3">{rowActions(p)}</td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-brand-mid-grey">{emptyText}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {assignDone && (
        <p className="mt-4 rounded-lg border border-brand-border-grey bg-brand-off-white px-4 py-2.5 text-xs text-brand-near-black">
          {t('admin.assignedNotice', { detail: assignDone })}
        </p>
      )}

      {verNotice && (
        <p className="mt-4 rounded-lg border border-brand-border-grey bg-brand-off-white px-4 py-2.5 text-xs text-brand-near-black">
          {verNotice}
        </p>
      )}
      {!verAvailable && (
        <p className="mt-4 rounded-lg border border-brand-border-grey bg-brand-off-white px-4 py-2.5 text-xs text-brand-mid-grey">
          {t('admin.verifier.notAvailable')}
        </p>
      )}

      {verTarget && (
        <AssignVerifierModal
          project={verTarget}
          onClose={() => setVerTarget(null)}
          onAssigned={notice => { setVerNotice(notice); setVerTarget(null); }}
          onUnavailable={() => { setVerAvailable(false); setVerTarget(null); }}
        />
      )}

      {delNotice && (
        <p className="mt-4 rounded-lg border border-brand-border-grey bg-brand-off-white px-4 py-2.5 text-xs text-brand-near-black">
          {delNotice}
        </p>
      )}

      {/*
        The consequence is spelled out per project rather than as a generic warning: the
        free-plan half is the part nobody expects, and it only applies to a free-tier
        project. See migration 069 — this genuinely does hand the owner a slot back.
      */}
      <ConfirmDelete
        open={!!delTarget}
        subject={delTarget?.name ?? ''}
        consequence={delTarget ? [
          t('admin.del.projectConsequence'),
          isFreeTier(delTarget.tier)
            ? t('admin.del.projectFreesSlot', {
                plan:  labels.tier(delTarget.tier),
                owner: delTarget.ownerName || delTarget.ownerEmail,
              })
            : '',
        ].filter(Boolean).join(' ') : undefined}
        busy={deleting}
        error={delError}
        onConfirm={handleDelete}
        onCancel={() => { setDelTarget(null); setDelError(null); }}
      />

      {assignTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setAssignTarget(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-6"
            role="dialog"
            aria-modal="true"
          >
            <h2 className="text-sm font-bold text-brand-near-black">{t('admin.assignTitle')}</h2>
            <p className="mt-1 text-xs text-brand-mid-grey">
              {t('admin.assignBodyPre')}{' '}
              <span className="font-medium text-brand-near-black">{assignTarget.name}</span>{' '}
              {t('admin.assignBodyPost')}
            </p>

            <input
              type="email"
              autoFocus
              value={assignEmail}
              onChange={e => setAssignEmail(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleAssign(); }}
              placeholder={t('admin.assignEmailPlaceholder')}
              aria-label={t('admin.assignEmailLabel')}
              className="mt-4 w-full rounded-lg border border-brand-border-grey px-3 py-2 text-sm text-brand-near-black placeholder:text-brand-mid-grey focus:border-brand-near-black focus:outline-none"
            />

            {assignError && (
              <p className="mt-2 text-xs text-state-alert" role="alert">{assignError}</p>
            )}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="flex-1 rounded-lg border border-brand-border-grey py-2 text-xs font-semibold text-brand-near-black hover:bg-brand-off-white"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleAssign}
                disabled={assigning || !assignEmail.trim()}
                className="flex-1 rounded-lg bg-brand-green py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                {assigning ? t('admin.assigning') : t('admin.assign')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
