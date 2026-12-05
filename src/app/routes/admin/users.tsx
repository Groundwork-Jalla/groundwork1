import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { KeyRound, Loader2, Mail, Search, Trash2, UserPlus } from 'lucide-react';
import { listAdminUsers, deleteUser, type AdminUser } from '@/lib/supabase/admin-users';
import {
  filterAdminUsers,
  summarizeUserLanguages,
  summarizeUserLifecycle,
  summarizeUserProjects,
  summarizeUserRoles,
  userLanguageOf,
  type JoinedFilter,
  type LanguageFilter,
  type LifecycleFlowFilter,
  type ProjectFilter,
  type RoleFilter,
} from '@/lib/admin/user-directory-filter';
import { ConfirmDelete } from '@/components/ui/ConfirmDelete';
import { useDomainLabels } from '@/lib/domain-labels';
import { useT } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';
import { CrmBackfillPanel } from '@/components/admin/CrmBackfillPanel';
import { PersonPreview, usePersonPreview } from '@/components/admin/PersonPreview';
import { UserRoleEditor } from '@/components/admin/UserRoleEditor';
import { AdminMessageUsersModal } from '@/components/admin/AdminMessageUsersModal';

const ROLE_STYLES: Record<string, string> = {
  admin:      'bg-brand-off-white text-state-active dark:bg-[#282828]',
  contractor: 'bg-brand-off-white text-state-active dark:bg-[#282828]',
  homeowner:  'bg-brand-off-white text-state-complete dark:bg-[#282828]',
};

const VALID_PROJECT_FILTERS: readonly ProjectFilter[] = ['all', 'no_projects', 'has_projects'];
const VALID_ROLE_FILTERS: readonly RoleFilter[] = ['all', 'client', 'contractor', 'admin'];
const VALID_LANGUAGE_FILTERS: readonly LanguageFilter[] = ['all', 'en', 'fr'];

export default function AdminUsers() {
  const t = useT();
  const labels = useDomainLabels();
  const [users, setUsers]   = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  // `?q=` is how global search arrives here — the row it found is the row on screen.
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const setQuery = (next: string) => {
    const p = new URLSearchParams(params);
    if (next) p.set('q', next); else p.delete('q');
    setParams(p, { replace: true });
    setSelectedIds(new Set());
  };

  const [projectFilter, setProjectFilterState] = useState<ProjectFilter>(() => {
    const raw = params.get('projects') as ProjectFilter | null;
    return raw && VALID_PROJECT_FILTERS.includes(raw) ? raw : 'all';
  });
  const [roleFilter, setRoleFilterState] = useState<RoleFilter>(() => {
    const raw = params.get('role') as RoleFilter | null;
    return raw && VALID_ROLE_FILTERS.includes(raw) ? raw : 'all';
  });
  const [joinedFilter, setJoinedFilterState] = useState<JoinedFilter>('all');
  const [joinedFrom, setJoinedFromState] = useState('');
  const [joinedTo, setJoinedToState] = useState('');
  const [lifecycleFilter, setLifecycleFilterState] = useState<LifecycleFlowFilter>('all');
  const [languageFilter, setLanguageFilterState] = useState<LanguageFilter>(() => {
    const raw = params.get('lang') as LanguageFilter | null;
    return raw && VALID_LANGUAGE_FILTERS.includes(raw) ? raw : 'all';
  });

  // Changing any filter clears manual selections so hidden users from a previous
  // filter can never be accidentally included in a Message Users send.
  const setProjectFilter = (next: ProjectFilter) => {
    setProjectFilterState(next);
    setSelectedIds(new Set());
  };
  const setRoleFilter = (next: RoleFilter) => {
    setRoleFilterState(next);
    setSelectedIds(new Set());
  };
  const setJoinedFilter = (next: JoinedFilter) => {
    setJoinedFilterState(next);
    if (next !== 'custom_range') {
      setJoinedFromState('');
      setJoinedToState('');
    }
    setSelectedIds(new Set());
  };
  const setJoinedFrom = (next: string) => {
    setJoinedFromState(next);
    setJoinedFilterState('custom_range');
    setSelectedIds(new Set());
  };
  const setJoinedTo = (next: string) => {
    setJoinedToState(next);
    setJoinedFilterState('custom_range');
    setSelectedIds(new Set());
  };
  const setLifecycleFilter = (next: LifecycleFlowFilter) => {
    setLifecycleFilterState(next);
    setSelectedIds(new Set());
  };
  const setLanguageFilter = (next: LanguageFilter) => {
    setLanguageFilterState(next);
    setSelectedIds(new Set());
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [messageOpen, setMessageOpen] = useState(false);

  const [target, setTarget]   = useState<AdminUser | null>(null);
  // Click a name, see what they signed up with — without leaving the list.
  const person = usePersonPreview();
  const [busy, setBusy]       = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const [notice, setNotice]   = useState<string | null>(null);
  const [typeTarget, setTypeTarget] = useState<AdminUser | null>(null);

  async function confirmDelete() {
    if (!target) return;
    setBusy(true); setDelError(null);
    try {
      const destroyed = await deleteUser(target.id);
      setUsers(prev => prev.filter(u => u.id !== target.id));
      setSelectedIds(prev => {
        if (!prev.has(target.id)) return prev;
        const next = new Set(prev);
        next.delete(target.id);
        return next;
      });
      setNotice(destroyed > 0
        ? t('admin.del.deletedWithProjects', { count: destroyed })
        : t('admin.del.deleted'));
      setTarget(null);
    } catch (err) {
      // The guards live in the database, so their messages are the authoritative ones.
      const msg = errorMessage(err, '');
      setDelError(
        msg.includes('self_delete') ? t('admin.del.selfDelete')
        : msg.includes('last_admin') ? t('admin.del.lastAdmin')
        : t('admin.del.failed'),
      );
    } finally {
      setBusy(false);
    }
  }

  // Reads auth.users through the admin_list_users() RPC (migration 032). The old
  // query asked profiles for email/tier/role — none of which are columns on it — and
  // swallowed the resulting 400, which is why this page always showed "0 registered".
  useEffect(() => {
    let alive = true;
    listAdminUsers()
      .then(rows => { if (alive) setUsers(rows); })
      .catch(()  => { if (alive) setError(t('admin.usersLoadFailed')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [t]);

  const summary = useMemo(() => summarizeUserProjects(users), [users]);
  const roleSummary = useMemo(() => summarizeUserRoles(users), [users]);
  const langSummary = useMemo(() => summarizeUserLanguages(users), [users]);
  const lifecycleSummary = useMemo(() => summarizeUserLifecycle(users), [users]);
  const filtered = useMemo(
    () => filterAdminUsers(users, {
      query,
      projectFilter,
      roleFilter,
      joinedFilter,
      joinedFrom,
      joinedTo,
      languageFilter,
      lifecycleFilter,
    }),
    [users, query, projectFilter, roleFilter, joinedFilter, joinedFrom, joinedTo, languageFilter, lifecycleFilter],
  );

  // Selection is strictly scoped to the currently visible filtered list so users
  // excluded by an active filter can never sneak into a broadcast.
  const visibleSelectedUsers = useMemo(
    () => filtered.filter(u => selectedIds.has(u.id)),
    [filtered, selectedIds],
  );
  const modalRecipients = visibleSelectedUsers.length > 0 ? visibleSelectedUsers : filtered;
  const allFilteredSelected = filtered.length > 0 && visibleSelectedUsers.length === filtered.length;
  const someFilteredSelected = visibleSelectedUsers.length > 0;

  function toggleOne(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAllFiltered() {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const u of filtered) next.delete(u.id);
      } else {
        for (const u of filtered) next.add(u.id);
      }
      return next;
    });
  }

  function openMessageModal() {
    setMessageOpen(true);
  }

  return (
    <div className="p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-near-black dark:text-white">{t('admin.allUsers')}</h1>
          <p className="mt-1 text-sm text-brand-mid-grey">
            {summary.total} registered · {summary.withProjects} with projects · {summary.withoutProjects} without projects
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-mid-grey" />
            <input
              type="text"
              placeholder={t('admin.searchUsers')}
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="min-h-10 w-full rounded-xl border border-brand-border-grey bg-white py-2 pl-9 pr-4 text-base sm:text-sm text-brand-near-black outline-none focus:ring-2 focus:ring-brand-near-black/20 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:placeholder:text-brand-mid-grey"
            />
          </div>
          <button
            type="button"
            onClick={openMessageModal}
            disabled={loading || modalRecipients.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-green bg-white px-3.5 py-2 text-sm font-semibold text-brand-green transition-colors hover:bg-brand-green hover:text-white disabled:opacity-40 dark:bg-[#1e1e1e] dark:hover:bg-brand-green"
          >
            <Mail className="size-4" />
            {visibleSelectedUsers.length > 0
              ? `Message Selected (${visibleSelectedUsers.length})`
              : `Message Shown (${filtered.length})`}
          </button>
          <Link
            to="/admin/users/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-green px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-green/90"
          >
            <UserPlus className="size-4" /> {t('admin.provision.button')}
          </Link>
        </div>
      </div>

      {/* Filter & selection toolbar */}
      {!loading && !error && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border-grey bg-white px-4 py-3 dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-brand-border-grey bg-brand-off-white p-0.5 text-xs font-semibold dark:border-[#2c2c2c] dark:bg-[#141414]">
              {([
                { id: 'all', label: `All (${summary.total})` },
                { id: 'no_projects', label: `No projects (${summary.withoutProjects})` },
                { id: 'has_projects', label: `Has projects (${summary.withProjects})` },
              ] as const).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProjectFilter(tab.id)}
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    projectFilter === tab.id
                      ? 'bg-brand-green text-white shadow-xs'
                      : 'text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by role"
              data-filter="role"
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value as RoleFilter)}
              className="rounded-xl border border-brand-border-grey bg-white px-3 py-1.5 text-xs font-semibold text-brand-near-black outline-none focus:ring-2 focus:ring-brand-near-black/20 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white"
            >
              <option value="all">All roles ({roleSummary.total})</option>
              <option value="client">Homeowners ({roleSummary.homeowners})</option>
              <option value="contractor">Contractors ({roleSummary.contractors})</option>
              <option value="admin">Admins ({roleSummary.admins})</option>
            </select>

            <select
              aria-label="Filter by join date"
              data-filter="joined"
              value={joinedFilter}
              onChange={e => setJoinedFilter(e.target.value as JoinedFilter)}
              className="rounded-xl border border-brand-border-grey bg-white px-3 py-1.5 text-xs font-semibold text-brand-near-black outline-none focus:ring-2 focus:ring-brand-near-black/20 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white"
            >
              <option value="all">Any join date</option>
              <option value="older_than_7d">Joined &gt; 7 days ago</option>
              <option value="last_7d">Joined last 7 days</option>
              <option value="custom_range">Custom date range…</option>
            </select>

            {joinedFilter === 'custom_range' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs" data-filter="joined-range">
                <label className="inline-flex items-center gap-1 text-brand-mid-grey">
                  <span>From</span>
                  <input
                    type="date"
                    aria-label="Joined from date"
                    value={joinedFrom}
                    max={joinedTo || undefined}
                    onChange={e => setJoinedFrom(e.target.value)}
                    className="rounded-lg border border-brand-border-grey bg-white px-2 py-1 text-xs font-medium text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white"
                  />
                </label>
                <label className="inline-flex items-center gap-1 text-brand-mid-grey">
                  <span>to</span>
                  <input
                    type="date"
                    aria-label="Joined to date"
                    value={joinedTo}
                    min={joinedFrom || undefined}
                    onChange={e => setJoinedTo(e.target.value)}
                    className="rounded-lg border border-brand-border-grey bg-white px-2 py-1 text-xs font-medium text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white"
                  />
                </label>
                {(joinedFrom || joinedTo) && (
                  <button
                    type="button"
                    onClick={() => setJoinedFilter('all')}
                    className="rounded-lg px-2 py-1 text-[11px] font-medium text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white"
                  >
                    Reset
                  </button>
                )}
              </div>
            )}

            <select
              aria-label="Filter by 7-day flow"
              data-filter="lifecycle-flow"
              value={lifecycleFilter}
              onChange={e => setLifecycleFilter(e.target.value as LifecycleFlowFilter)}
              className="rounded-xl border border-brand-border-grey bg-white px-3 py-1.5 text-xs font-semibold text-brand-near-black outline-none focus:ring-2 focus:ring-brand-near-black/20 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white"
            >
              <option value="all">All 7-day flow ({lifecycleSummary.total})</option>
              <option value="not_enrolled">Not in 7-day flow ({lifecycleSummary.notEnrolled})</option>
              <option value="enrolled">In 7-day flow ({lifecycleSummary.enrolled})</option>
            </select>

            <div
              role="group"
              aria-label="Filter by language"
              data-filter="language"
              className="inline-flex rounded-xl border border-brand-border-grey bg-brand-off-white p-0.5 text-xs font-semibold dark:border-[#2c2c2c] dark:bg-[#141414]"
            >
              {([
                { id: 'all', label: `All langs (${langSummary.total})` },
                { id: 'en', label: `English (${langSummary.english})` },
                { id: 'fr', label: `Français (${langSummary.french})` },
              ] as const).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={languageFilter === tab.id}
                  onClick={() => setLanguageFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                    languageFilter === tab.id
                      ? 'bg-brand-green text-white shadow-xs'
                      : 'text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-brand-mid-grey">
              Showing <strong className="text-brand-near-black dark:text-white">{filtered.length}</strong>
              {visibleSelectedUsers.length > 0 && (
                <> · <strong className="text-brand-green">{visibleSelectedUsers.length} selected</strong></>
              )}
            </span>
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={toggleAllFiltered}
                className="rounded-lg border border-brand-border-grey px-2.5 py-1 font-semibold text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:text-white dark:hover:bg-[#282828]"
              >
                {allFilteredSelected ? 'Deselect shown' : `Select shown (${filtered.length})`}
              </button>
            )}
            {visibleSelectedUsers.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-lg px-2 py-1 font-medium text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className="mb-4 mt-4 rounded-xl border border-state-complete/30 px-4 py-2.5 text-sm text-state-complete">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-brand-mid-grey">
          <Loader2 className="size-4 animate-spin" /> {t('common.loading')}
        </div>
      ) : error ? (
        <p role="alert" className="mt-4 rounded-xl border border-brand-border-grey bg-brand-off-white px-4 py-3 text-sm text-brand-near-black dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white">
          {error}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-brand-border-grey bg-white dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
          <table className="w-full text-sm">
            <thead className="border-b border-brand-border-grey bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#141414]">
              <tr>
                <th className="w-10 px-4 py-3 text-left">
                  <input
                    type="checkbox"
                    aria-label="Select all visible users"
                    checked={allFilteredSelected}
                    ref={el => {
                      if (el) el.indeterminate = !allFilteredSelected && someFilteredSelected;
                    }}
                    onChange={toggleAllFiltered}
                    className="size-4 rounded border-brand-border-grey accent-brand-green"
                  />
                </th>
                {['Name', 'Email', 'Lang', 'Role', 'Plan', 'Projects', 'Joined', '', ''].map((h, i) => (
                  <th key={`${h}-${i}`} className="text-left px-4 py-3 text-xs font-semibold text-brand-mid-grey uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border-grey dark:divide-[#2c2c2c]">
              {filtered.map(u => {
                const checked = selectedIds.has(u.id);
                return (
                  <tr
                    key={u.id}
                    className={`transition-colors hover:bg-brand-off-white dark:hover:bg-[#252525] ${checked ? 'bg-emerald-50/40 dark:bg-emerald-950/30' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${u.fullName || u.email}`}
                        checked={checked}
                        onChange={() => toggleOne(u.id)}
                        className="size-4 rounded border-brand-border-grey accent-brand-green"
                      />
                    </td>
                    <td className="max-w-[220px] px-4 py-3 font-medium text-brand-near-black dark:text-white">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => person.open({ userId: u.id, email: u.email }, u.roles)}
                          title={t('admin.person.view')}
                          className="min-w-0 truncate text-left underline-offset-2 hover:underline"
                        >
                          {u.fullName || u.email}
                        </button>
                        {(u.gender === 'male' || u.gender === 'female') && (
                          <span
                            data-user-gender={u.gender}
                            className="shrink-0 rounded-full border border-brand-border-grey bg-brand-off-white px-1.5 py-0.5 text-[10px] font-semibold text-brand-mid-grey dark:border-[#333] dark:bg-[#282828] dark:text-zinc-300"
                          >
                            {u.gender === 'male' ? 'Male' : 'Female'}
                          </span>
                        )}
                      </div>
                      {/* Set up by an admin and not yet used: the temporary password is still
                          the only way in, so this is the account to chase, not to trust. */}
                      {u.mustChangePassword && (
                        <span
                          className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-state-active"
                          title={t('admin.provision.awaitingHint')}
                        >
                          <KeyRound className="size-3" /> {t('admin.provision.awaiting')}
                        </span>
                      )}
                    </td>
                    <td className="max-w-[200px] px-4 py-3 text-brand-mid-grey">
                      <span className="block truncate">{u.email}</span>
                      {u.lastEmailedAt && (
                        <span
                          data-user-last-emailed
                          title={u.lastEmailedSubject ? `Last broadcast: ${u.lastEmailedSubject}` : 'Received broadcast email'}
                          className="mt-0.5 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-green dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          Emailed {new Date(u.lastEmailedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          userLanguageOf(u) === 'fr'
                            ? 'border border-brand-green/25 bg-emerald-50 text-brand-green dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-brand-off-white text-brand-mid-grey dark:bg-[#282828] dark:text-zinc-300'
                        }`}
                      >
                        {userLanguageOf(u).toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${ROLE_STYLES[u.roles] ?? 'bg-brand-off-white text-brand-mid-grey dark:bg-[#282828] dark:text-zinc-300'}`}>
                        {u.roles || t('admin.roleClient')}
                      </span>
                      <button type="button" onClick={() => setTypeTarget(u)} className="mt-1 block text-xs text-brand-green underline">
                        {t('admin.roleEdit.title')}
                      </button>
                    </td>
                    {/* "Plan" is the most recent project's tier, so it is blank for anyone
                        with no projects — which reads as a billing gap when it is really a
                        signup that never started anything. The count next to it says which. */}
                    <td className="px-4 py-3 text-brand-mid-grey">{u.tier ? labels.tier(u.tier) : '—'}</td>
                    <td className="px-4 py-3 text-brand-mid-grey tabular-nums">{u.projectCount}</td>
                    <td className="px-4 py-3 text-brand-mid-grey text-xs">
                      <span className="block">
                        {new Date(u.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                      {u.inLifecycleFlow && (
                        <span
                          data-user-in-lifecycle
                          title={`7-day flow status: ${u.lifecycleFlowStatus ?? 'enrolled'}`}
                          className="mt-0.5 inline-block rounded bg-brand-off-white px-1.5 py-0.5 text-[10px] font-medium text-brand-mid-grey dark:bg-[#282828] dark:text-zinc-300"
                        >
                          7d flow
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] font-mono text-brand-mid-grey">{u.id.slice(0, 8)}…</span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button" onClick={() => setTarget(u)}
                        aria-label={`${t('admin.del.confirm')} ${u.email}`}
                        className="flex size-7 items-center justify-center rounded-lg text-brand-mid-grey transition-colors hover:bg-brand-off-white hover:text-state-alert dark:hover:bg-[#282828]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-sm text-brand-mid-grey">
                    {query
                      ? `No users match "${query}" under the current filters.`
                      : 'No users match the selected filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <CrmBackfillPanel kind="users" />
      <PersonPreview reference={person.ref} rolesHint={person.rolesHint} onClose={person.close} />
      {typeTarget && <UserRoleEditor key={typeTarget.id} user={typeTarget} onClose={() => setTypeTarget(null)} onSaved={roles => {
        setUsers(previous => previous.map(row => row.id === typeTarget.id ? { ...row, roles } : row));
        setNotice(t('admin.roleEdit.done')); setTypeTarget(null);
      }} />}
      <AdminMessageUsersModal
        open={messageOpen}
        recipients={modalRecipients}
        onClose={() => setMessageOpen(false)}
        onSent={res => {
          if (res.sentRecipients.length > 0) {
            const sentIds = new Set(res.sentRecipients.map(r => r.id));
            const nowIso = new Date().toISOString();
            setUsers(prev => prev.map(u => (sentIds.has(u.id) ? { ...u, lastEmailedAt: nowIso } : u)));
          }
          if (res.lifecycleEnrolled > 0) {
            void listAdminUsers().then(rows => setUsers(rows)).catch(() => undefined);
          }
          setNotice(
            `Email sent to ${res.sent} user${res.sent === 1 ? '' : 's'}${res.failed > 0 ? ` (${res.failed} failed)` : ''}${res.lifecycleEnrolled > 0 ? ` · ${res.lifecycleEnrolled} enrolled in 7-day flow` : ''}.`,
          );
        }}
      />
      <ConfirmDelete
        open={!!target}
        subject={target?.email ?? ''}
        consequence={target ? (target.projectCount > 0
          ? t('admin.del.userProjects', { count: target.projectCount })
          : t('admin.del.userNoProjects')) : undefined}
        busy={busy}
        error={delError}
        onConfirm={confirmDelete}
        onCancel={() => { setTarget(null); setDelError(null); }}
      />
    </div>
  );
}
