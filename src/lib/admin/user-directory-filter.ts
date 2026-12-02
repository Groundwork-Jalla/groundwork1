import type { AdminUser } from '@/lib/supabase/admin-users';

export type ProjectFilter = 'all' | 'no_projects' | 'has_projects';
export type RoleFilter = 'all' | 'client' | 'contractor' | 'admin';
export type JoinedFilter = 'all' | 'older_than_7d' | 'last_7d' | 'custom_range';
export type LanguageFilter = 'all' | 'en' | 'fr';
export type LifecycleFlowFilter = 'all' | 'not_enrolled' | 'enrolled';

export interface UserDirectoryFilter {
  query: string;
  projectFilter: ProjectFilter;
  roleFilter: RoleFilter;
  joinedFilter?: JoinedFilter;
  /** Optional inclusive calendar bounds (YYYY-MM-DD) used when joinedFilter === 'custom_range'. */
  joinedFrom?: string;
  joinedTo?: string;
  languageFilter?: LanguageFilter;
  lifecycleFilter?: LifecycleFlowFilter;
  nowMs?: number;
}

export interface UserProjectSummary {
  total: number;
  withProjects: number;
  withoutProjects: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function roleList(roles: string): string[] {
  return roles
    .split(',')
    .map(r => r.trim().toLowerCase())
    .filter(Boolean);
}

export function matchesRoleFilter(user: Pick<AdminUser, 'roles'>, roleFilter: RoleFilter): boolean {
  if (roleFilter === 'all') return true;
  const list = roleList(user.roles);
  if (roleFilter === 'admin') return list.includes('admin');
  if (roleFilter === 'contractor') return list.includes('contractor');
  // Plain Homeowner / client accounts hold no contractor or admin role (migration 032).
  return !list.includes('contractor') && !list.includes('admin');
}

export function matchesProjectFilter(
  user: Pick<AdminUser, 'projectCount'>,
  projectFilter: ProjectFilter,
): boolean {
  if (projectFilter === 'no_projects') return user.projectCount === 0;
  if (projectFilter === 'has_projects') return user.projectCount > 0;
  return true;
}

export function isJoinedWithinDays(createdAt: string, days = 7, nowMs = Date.now()): boolean {
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts < days * 24 * 60 * 60 * 1000;
}

export function isEmailedWithinHours(
  lastEmailedAt: string | null | undefined,
  hours = 24,
  nowMs = Date.now(),
): boolean {
  if (!lastEmailedAt) return false;
  const ts = Date.parse(lastEmailedAt);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts < hours * 60 * 60 * 1000;
}

const EXTRACT_EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

/**
 * Extract normalized lowercase emails from any pasted list (plain emails, CSV, Resend
 * export lines, or "email — error" bullets) so admins can exclude already-sent users.
 */
export function parseEmailExclusionList(raw: string): Set<string> {
  const out = new Set<string>();
  const matches = raw.match(EXTRACT_EMAIL_RE);
  if (!matches) return out;
  for (const m of matches) out.add(m.trim().toLowerCase());
  return out;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Inclusive UTC calendar date-range check (e.g. 2026-08-01 through 2026-08-31). */
export function matchesJoinedDateRange(
  createdAt: string,
  fromDate?: string,
  toDate?: string,
): boolean {
  const from = (fromDate ?? '').trim();
  const to = (toDate ?? '').trim();
  if (!from && !to) return true;
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return false;
  if (from && ISO_DATE_RE.test(from)) {
    const startMs = Date.parse(`${from}T00:00:00.000Z`);
    if (Number.isFinite(startMs) && ts < startMs) return false;
  }
  if (to && ISO_DATE_RE.test(to)) {
    const endMs = Date.parse(`${to}T23:59:59.999Z`);
    if (Number.isFinite(endMs) && ts > endMs) return false;
  }
  return true;
}

export function matchesJoinedFilter(
  user: Pick<AdminUser, 'createdAt'>,
  joinedFilter: JoinedFilter = 'all',
  nowMs = Date.now(),
  joinedFrom?: string,
  joinedTo?: string,
): boolean {
  if (joinedFilter === 'all') return true;
  if (joinedFilter === 'custom_range') {
    return matchesJoinedDateRange(user.createdAt, joinedFrom, joinedTo);
  }
  const ts = Date.parse(user.createdAt);
  if (!Number.isFinite(ts)) return joinedFilter === 'older_than_7d';
  const recent = nowMs - ts < SEVEN_DAYS_MS;
  return joinedFilter === 'last_7d' ? recent : !recent;
}

export function matchesLifecycleFilter(
  user: Partial<Pick<AdminUser, 'inLifecycleFlow'>>,
  lifecycleFilter: LifecycleFlowFilter = 'all',
): boolean {
  if (lifecycleFilter === 'all') return true;
  const enrolled = user.inLifecycleFlow === true;
  return lifecycleFilter === 'enrolled' ? enrolled : !enrolled;
}

export function summarizeUserLifecycle(
  users: readonly Partial<Pick<AdminUser, 'inLifecycleFlow'>>[],
): { total: number; enrolled: number; notEnrolled: number } {
  let enrolled = 0;
  for (const u of users) {
    if (u.inLifecycleFlow === true) enrolled++;
  }
  return { total: users.length, enrolled, notEnrolled: users.length - enrolled };
}

export function userLanguageOf(user: Partial<Pick<AdminUser, 'preferredLang'>>): 'en' | 'fr' {
  return user.preferredLang === 'fr' ? 'fr' : 'en';
}

export function matchesLanguageFilter(
  user: Partial<Pick<AdminUser, 'preferredLang'>>,
  languageFilter: LanguageFilter = 'all',
): boolean {
  if (languageFilter === 'all') return true;
  return userLanguageOf(user) === languageFilter;
}

export function summarizeUserRoles(
  users: readonly Pick<AdminUser, 'roles'>[],
): { total: number; homeowners: number; contractors: number; admins: number } {
  let homeowners = 0;
  let contractors = 0;
  let admins = 0;
  for (const u of users) {
    if (matchesRoleFilter(u, 'admin')) admins++;
    if (matchesRoleFilter(u, 'contractor')) contractors++;
    if (matchesRoleFilter(u, 'client')) homeowners++;
  }
  return { total: users.length, homeowners, contractors, admins };
}

export function summarizeUserLanguages(
  users: readonly Partial<Pick<AdminUser, 'preferredLang'>>[],
): { total: number; english: number; french: number } {
  let french = 0;
  for (const u of users) {
    if (userLanguageOf(u) === 'fr') french++;
  }
  return { total: users.length, english: users.length - french, french };
}

export function filterAdminUsers<T extends Pick<AdminUser, 'email' | 'fullName' | 'roles' | 'country' | 'projectCount'> & Partial<Pick<AdminUser, 'createdAt' | 'preferredLang' | 'inLifecycleFlow'>>>(
  users: readonly T[],
  filter: UserDirectoryFilter,
): T[] {
  const q = filter.query.trim().toLowerCase();
  const joinedFilter = filter.joinedFilter ?? 'all';
  const languageFilter = filter.languageFilter ?? 'all';
  const lifecycleFilter = filter.lifecycleFilter ?? 'all';
  const nowMs = filter.nowMs ?? Date.now();
  return users.filter(u => {
    if (!matchesProjectFilter(u, filter.projectFilter)) return false;
    if (!matchesRoleFilter(u, filter.roleFilter)) return false;
    if (!matchesLanguageFilter(u, languageFilter)) return false;
    if (!matchesLifecycleFilter(u, lifecycleFilter)) return false;
    if (joinedFilter !== 'all' && !matchesJoinedFilter({ createdAt: u.createdAt ?? '' }, joinedFilter, nowMs, filter.joinedFrom, filter.joinedTo)) {
      return false;
    }
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q)
      || u.fullName.toLowerCase().includes(q)
      || u.roles.toLowerCase().includes(q)
      || u.country.toLowerCase().includes(q)
    );
  });
}

export function summarizeUserProjects(
  users: readonly Pick<AdminUser, 'projectCount'>[],
): UserProjectSummary {
  let withProjects = 0;
  let withoutProjects = 0;
  for (const u of users) {
    if (u.projectCount > 0) withProjects++;
    else withoutProjects++;
  }
  return {
    total: users.length,
    withProjects,
    withoutProjects,
  };
}
