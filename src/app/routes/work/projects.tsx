import { SharedProjects } from '@/components/contractor/SharedProjects';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { fetchAssignedProjects, type AssignedProject } from '@/lib/supabase/contractor-work';
import { fetchViewerSummaries, type ViewerSummary } from '@/lib/supabase/project-viewers';
import { deleteOwnContractorProject } from '@/lib/supabase/contractor-payments';
import { archiveProject } from '@/lib/supabase/projects';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { StagePipeline, currentStage } from '@/components/contractor/StagePipeline';
import { useProjectMoney } from '@/lib/budget/use-project-money';
import { useStageLabels } from '@/lib/stage-labels';
import { formatDate } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

// =========================================================
// Every build this contractor is on.
//
// Redesigned 29 Oct 2026. One row per build, and the row leads with the stage
// pipeline rather than a percentage bar: "47% done" tells a contractor nothing they
// can act on, whereas the lit dot is the stage they are standing in.
//
// The list is RLS-bounded — see contractor-work.ts. The filters below narrow what is
// already theirs; nothing here is access control.
// =========================================================

type Filter = 'all' | 'inProgress' | 'awaiting' | 'handedOver';

/** A build with every stage complete. Needs at least one stage to mean anything. */
function isHandedOver(a: AssignedProject): boolean {
  return a.totalStages > 0 && a.completedStages === a.totalStages;
}

function matches(a: AssignedProject, filter: Filter): boolean {
  switch (filter) {
    case 'inProgress':  return a.activeStage !== null;
    case 'awaiting':    return a.stages.some(s => s.status === 'pending_review');
    case 'handedOver':  return isHandedOver(a);
    default:            return true;
  }
}

export default function ContractorProjects() {
  const t = useT();
  const { lang } = useLanguage();
  const { user } = useAuth();
  const [projects, setProjects] = useState<AssignedProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  /** The client named on each row, as the screen shows one. */
  const [clients, setClients] = useState<Map<string, ViewerSummary>>(new Map());
  const [deleteTarget, setDeleteTarget] = useState<AssignedProject | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNeedsArchive, setDeleteNeedsArchive] = useState(false);

  async function handleConfirmDelete() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    setDeleteNeedsArchive(false);
    try {
      await deleteOwnContractorProject(deleteTarget.project.id);
      setProjects(prev => (prev ?? []).filter(a => a.project.id !== deleteTarget.project.id));
      setDeleteTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/project_has_activity/.test(msg)) {
        setDeleteNeedsArchive(true);
        setDeleteError(lang === 'fr'
          ? 'Ce projet a déjà un client actif, des reçus ou des étapes terminées et ne peut pas être supprimé définitivement. Archivez-le à la place.'
          : 'This project already has a joined client, payment receipts, or completed stages and cannot be permanently deleted. Archive it instead.');
      } else {
        setDeleteError(errorMessage(err, t('common.somethingWrong')));
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleArchiveFallback() {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await archiveProject(deleteTarget.project.id);
      setProjects(prev => (prev ?? []).filter(a => a.project.id !== deleteTarget.project.id));
      setDeleteTarget(null);
      setDeleteNeedsArchive(false);
    } catch (err) {
      setDeleteError(errorMessage(err, t('project.danger.errArchive')));
    } finally {
      setDeleteBusy(false);
    }
  }

  useEffect(() => {
    let alive = true;
    fetchAssignedProjects()
      .then(async p => {
        if (!alive) return;
        setProjects(p);
        const v = await fetchViewerSummaries(p.map(a => a.project.id)).catch(() => new Map());
        if (alive) setClients(v);
      })
      .catch(() => { if (alive) { setProjects([]); setError(t('contractor.loadFailed')); } });
    return () => { alive = false; };
  }, [t]);

  const counts = useMemo(() => {
    const rows = projects ?? [];
    return {
      all:         rows.length,
      inProgress:  rows.filter(a => matches(a, 'inProgress')).length,
      awaiting:    rows.filter(a => matches(a, 'awaiting')).length,
      handedOver:  rows.filter(a => matches(a, 'handedOver')).length,
    };
  }, [projects]);

  const visible = (projects ?? []).filter(a => matches(a, filter));

  const FILTERS: { id: Filter; label: string; n: number }[] = [
    { id: 'all',        label: t('contractor.projects.filterAll'),        n: counts.all },
    { id: 'inProgress', label: t('contractor.projects.filterInProgress'), n: counts.inProgress },
    // "Awaiting verification" is hidden until the feature ships (30 Oct 2026). The
    // filter and its `matches()` arm stay, so restoring it is this one line.
    { id: 'handedOver', label: t('contractor.projects.filterHandedOver'), n: counts.handedOver },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* "New project" belongs HERE as well as on the dashboard. It is on the
          approved Projects screen and was missed in the first build — a contractor
          who went to Projects to start one found no way to do it, which stopped a
          partner mid-onboarding call on 30 Oct. */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-near-black dark:text-white">
            {t('contractor.projects.title')}
          </h1>
          <p className="mt-1 text-sm text-brand-mid-grey">{t('contractor.projects.subtitle')}</p>
        </div>
        <Link to="/projects/new"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-green px-3.5 py-2 text-sm font-semibold text-white">
          <Plus className="size-4" aria-hidden />{t('contractorOwnProject.promptCta')}
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-state-alert/30 bg-brand-off-white px-4 py-3 text-sm dark:bg-[#1e1e1e]">
          {error}
        </p>
      )}

      <SharedProjects assignedIds={(projects ?? []).map(row => row.project.id)} />

      {/* The chrome is rendered before the data arrives. It used to return a bare
          spinner, so on a slow connection a contractor saw a page with no heading
          and — worse — no way to start a project. */}
      {projects === null ? (
        <p className="flex items-center gap-2 py-16 text-sm text-brand-mid-grey">
          <Loader2 className="size-4 animate-spin" /> {t('common.loading')}
        </p>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border-grey px-4 py-14 text-center">
          <p className="text-sm font-medium text-brand-near-black dark:text-white">
            {t('contractor.projects.emptyTitle')}
          </p>
          <p className="mt-1 text-xs text-brand-mid-grey">{t('contractor.projects.emptyBody')}</p>
          <Link to="/projects/new"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-brand-green px-4 py-2.5 text-sm font-semibold text-white">
            <Plus className="size-4" aria-hidden />{t('contractorOwnProject.promptCta')}
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  filter === f.id
                    ? 'border-brand-green bg-brand-green font-semibold text-white'
                    : 'border-brand-border-grey bg-white text-brand-mid-grey hover:text-brand-near-black dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:hover:text-white',
                )}
              >
                {f.label}
                <span className={cn('ml-1.5 font-mono text-[10px] tabular-nums',
                  filter === f.id ? 'opacity-60' : 'text-brand-mid-grey')}>
                  {f.n}
                </span>
              </button>
            ))}
          </div>

          {visible.length === 0 ? (
            <p className="py-10 text-center text-sm text-brand-mid-grey">
              {t('contractor.projects.noneInFilter')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {visible.map(a => (
                <li key={a.project.id}>
                  <ProjectRow
                    assigned={a}
                    client={clients.get(a.project.id) ?? null}
                    canDelete={a.project.user_id === user?.id && a.project.workflow_origin === 'contractor'}
                    onRequestDelete={() => {
                      setDeleteError(null);
                      setDeleteNeedsArchive(false);
                      setDeleteTarget(a);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {deleteTarget && (
        <ConfirmModal
          open={!!deleteTarget}
          destructive={!deleteNeedsArchive}
          title={deleteNeedsArchive
            ? (lang === 'fr' ? `Archiver « ${deleteTarget.project.name} » ?` : `Archive “${deleteTarget.project.name}”?`)
            : (lang === 'fr' ? `Supprimer « ${deleteTarget.project.name} » ?` : `Delete “${deleteTarget.project.name}”?`)}
          description={deleteNeedsArchive
            ? (lang === 'fr'
              ? 'Le projet sera retiré de votre liste active tout en conservant son historique et ses documents.'
              : 'The project will be removed from your active list while keeping its history and documents.')
            : (lang === 'fr'
              ? 'Cette action supprime définitivement ce projet, ses étapes et ses documents (uniquement possible avant qu’un client ne rejoigne le projet ou que des reçus soient enregistrés).'
              : 'This permanently deletes this project, its stages, and its documents (only allowed before a client joins or payment receipts are recorded).')}
          confirmLabel={deleteNeedsArchive
            ? (lang === 'fr' ? 'Archiver le projet' : 'Archive project')
            : (lang === 'fr' ? 'Supprimer définitivement' : 'Delete permanently')}
          cancelLabel={t('common.cancel')}
          loading={deleteBusy}
          error={deleteError}
          onCancel={() => { if (!deleteBusy) { setDeleteTarget(null); setDeleteError(null); setDeleteNeedsArchive(false); } }}
          onConfirm={() => { void (deleteNeedsArchive ? handleArchiveFallback() : handleConfirmDelete()); }}
        />
      )}
    </div>
  );
}

function ProjectRow({ assigned, client, canDelete, onRequestDelete }: {
  assigned: AssignedProject;
  client: ViewerSummary | null;
  canDelete: boolean;
  onRequestDelete: () => void;
}) {
  const t = useT();
  const { lang } = useLanguage();
  const { stageLabel } = useStageLabels();
  const money = useProjectMoney(assigned.project);
  const { project, stages } = assigned;

  // The stage the lit dot marks. Read as a row, from the same rule as the pipeline:
  // `assigned.activeStage` only knows `active` and `pending_review`, so a stage whose
  // approved work is waiting on the client's payment left it null while the dot was
  // lit — and the label below dereferenced it. Crash on /work/projects, 13 Nov 2026.
  const standing = currentStage(stages);
  const awaiting = stages.some(s => s.status === 'pending_review');

  // What releases on the stage the contractor is standing in. Null — not 0 — when
  // there is no such stage or it carries no milestone, because "0 XAF" and "nothing
  // is due yet" are different statements and only one of them is true here.
  const due = money.pair(standing?.payment_milestone_usd ?? null, standing?.milestone_amount);

  // `awaiting` is deliberately not a state a row may show while verification is
  // hidden: it would name a step the contractor cannot see or act on.
  const state = isHandedOver(assigned)
    ? { label: t('contractor.projects.handedOver'),    tone: 'complete' as const }
    : standing === null
      ? { label: t('contractor.projects.notStarted'),  tone: 'locked' as const }
      : { label: stageLabel(standing),                 tone: 'active' as const };

  return (
    <Link
      to={`/work/projects/${project.id}`}
      className="block rounded-2xl border border-brand-border-grey bg-white px-4 pb-3.5 pt-3 transition-colors hover:border-brand-mid-grey dark:border-[#2c2c2c] dark:bg-[#1e1e1e]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 truncate text-sm font-semibold text-brand-near-black dark:text-white">
          {project.name}
          <span className="ml-2 text-xs font-normal text-brand-mid-grey">
            {[project.city, project.country].filter(Boolean).join(' · ')}
          </span>
        </p>
        <div className="flex shrink-0 items-center gap-2.5">
          <p className={cn('flex shrink-0 items-center gap-1.5 text-xs font-semibold',
            state.tone === 'complete' && 'text-state-complete',
            state.tone === 'locked'   && 'text-brand-mid-grey',
            state.tone === 'active'   && 'text-brand-near-black dark:text-white',
          )}>
            <span aria-hidden className={cn('size-1.5 rounded-full',
              state.tone === 'complete' && 'bg-state-complete',
              state.tone === 'locked'   && 'bg-brand-border-grey',
              state.tone === 'active'   && 'bg-brand-green',
            )} />
            {state.label}
          </p>
          {canDelete && (
            <button
              type="button"
              data-action="delete-contractor-project"
              aria-label={lang === 'fr' ? `Supprimer ${project.name}` : `Delete ${project.name}`}
              title={lang === 'fr' ? 'Supprimer le projet' : 'Delete project'}
              onClick={e => {
                e.preventDefault();
                e.stopPropagation();
                onRequestDelete();
              }}
              className="flex size-9 items-center justify-center rounded-lg text-brand-mid-grey transition-colors hover:bg-state-alert/10 hover:text-state-alert"
            >
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <StagePipeline stages={stages} className="mb-3" />

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-brand-border-grey pt-2.5 dark:border-[#2c2c2c]">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Column label={t('contractor.projects.colStage')}>
            {standing
              ? t('contractor.projects.stageNumber', { n: standing.stage_number, name: stageLabel(standing) })
              : assigned.totalStages > 0
                ? t('contractor.projects.stageOf', { n: assigned.completedStages, total: assigned.totalStages })
                : t('contractor.projects.noStages')}
          </Column>
          <Column label={t('contractor.projects.colClient')}>
            {client
              ? t(client.accepted ? 'contractor.projects.clientAccepted' : 'contractor.projects.clientInvited',
                  { name: client.label })
              : t('contractor.projects.notInvited')}
          </Column>
          <Column label={t('contractor.projects.colActivity')}>
            {formatDate(project.updated_at)}
          </Column>
        </div>

        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-mid-grey">
            {t('contractor.projects.colNextRelease')}
          </p>
          {due ? (
            <>
              <p className="font-mono text-sm font-semibold tabular-nums text-brand-near-black dark:text-white">
                {project.budget_source !== 'boq' && (project.pricing_revision ?? 0) === 0
                  ? (lang === 'fr' ? `Estimé · ${due.local}` : `Estimated ${due.local}`)
                  : due.local}
              </p>
              {due.usd && <p className="font-mono text-[11px] text-brand-mid-grey">≈ {due.usd}</p>}
            </>
          ) : (
            <p className="text-xs text-brand-mid-grey">{t('contractor.projects.nothingDue')}</p>
          )}
        </div>
      </div>
    </Link>
  );
}

function Column({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-mid-grey">{label}</p>
      <p className="mt-0.5 truncate text-xs font-semibold text-brand-near-black dark:text-white">{children}</p>
    </div>
  );
}
