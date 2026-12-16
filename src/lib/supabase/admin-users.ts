import { ACCOUNT_ROLE_CHANGED, roleAssignmentMatches, type AccountRole } from '@/lib/auth/account-role';
import { signupGenderOf, type SignupGender } from '@/lib/auth/signup-account';
import { supabase } from './client';

// =========================================================
// Admin user directory
//
// Email lives in auth.users, which the browser cannot read and should not be able
// to. `admin_list_users()` (migration 032) is the narrow exception: SECURITY DEFINER
// so it can reach auth.users, with is_admin() re-checked inside.
//
// The admin project/review/budget screens used to embed `profiles!inner(...)` off
// `projects` to get the owner. PostgREST cannot infer that relationship — the FK on
// projects.user_id points at auth.users, not profiles — so those requests 400'd and,
// because the pages ignored `error`, rendered as empty lists. They now resolve owners
// through this directory and merge client-side, which also means a project whose owner
// has no profile row still appears instead of being silently dropped by the `!inner`.
// =========================================================

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  country: string;
  /** Comma-joined roles from user_roles. Empty string for a plain client. */
  roles: string;
  /** Tier of their most recent project; null when they have none. */
  tier: string | null;
  /** How many projects they own — all of which die with the account. */
  projectCount: number;
  createdAt: string;
  /** The admin who created the account for them; null for a self sign-up. */
  provisionedBy: string | null;
  /** Still on the temporary password the admin handed over (migration 083). */
  mustChangePassword: boolean;
  lastSignInAt: string | null;
  /** Optional phone number from profiles.phone (used for WhatsApp CRM messaging). */
  phone?: string | null;
  /** Account language from profiles.preferred_lang (or French partner signup). Defaults to 'en'. */
  preferredLang?: 'en' | 'fr';
  /** Optional gender chosen at signup (profiles.gender). Null/undefined if not recorded. */
  gender?: SignupGender | null;
  /** Latest successful admin broadcast timestamp & subject (admin_broadcast_deliveries). */
  lastEmailedAt?: string | null;
  lastEmailedSubject?: string | null;
  /** Whether this user has ever been enrolled in Groundwork's 7-day lifecycle flow. */
  inLifecycleFlow?: boolean;
  lifecycleFlowStatus?: 'active' | 'completed' | 'exited' | 'suppressed' | null;
}

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === 'string' ? v : '');

export async function setUserRole(userId: string, role: AccountRole, expectedRoles: string): Promise<string> {
  return (await setUserRoleDetailed(userId, role, expectedRoles)).roles;
}

export interface UserRoleChange {
  roles: string;
  correctedProjects: string[];
  reviewProjects: string[];
  notificationQueued: boolean;
}

export async function setUserRoleDetailed(userId: string, role: AccountRole, expectedRoles: string): Promise<UserRoleChange> {
  const { data, error } = await supabase.rpc('admin_set_user_role', { p_user: userId, p_role: role, p_expected_roles: expectedRoles });
  if (error) throw error;
  if (data?.user_id !== userId || data.role !== role || typeof data.roles !== 'string' || !roleAssignmentMatches(data.roles, role)) throw new Error('account_role_update_failed');
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ACCOUNT_ROLE_CHANGED, { detail: { userId } }));
  const projects = (value: unknown): string[] => Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id)) : [];
  return { roles: data.roles, correctedProjects: projects(data.corrected_projects), reviewProjects: projects(data.review_projects), notificationQueued: typeof data.notification_id === 'string' };
}

export type AccountType = 'client' | 'contractor';
export function accountType(roles: string): AccountType {
  return roles.split(',').some(role => role.trim() === 'contractor') ? 'contractor' : 'client';
}
export async function setAccountType(userId: string, type: AccountType, expected: AccountType): Promise<string> {
  const { data, error } = await supabase.rpc('admin_set_account_type', {
    p_user: userId, p_type: type, p_expected_type: expected,
  });
  if (error) throw error;
  if (typeof data?.roles !== 'string' || data.account_type !== type) throw new Error('account_type_update_failed');
  return data.roles;
}

export function mergeUserProjectCounts(
  users: AdminUser[],
  memberships: {
    owned: { id: string; user_id: string | null }[];
    invites: { project_id: string | null; contractor_id: string | null }[];
    viewers: { project_id: string | null; user_id: string | null }[];
  },
): AdminUser[] {
  const byUser = new Map<string, Set<string>>();
  const add = (uid: string | null | undefined, pid: string | null | undefined) => {
    if (!uid || !pid) return;
    let set = byUser.get(uid);
    if (!set) {
      set = new Set<string>();
      byUser.set(uid, set);
    }
    set.add(pid);
  };

  for (const row of memberships.owned) add(row.user_id, row.id);
  for (const row of memberships.invites) add(row.contractor_id, row.project_id);
  for (const row of memberships.viewers) add(row.user_id, row.project_id);

  return users.map(u => {
    const merged = byUser.get(u.id)?.size ?? 0;
    return merged > u.projectCount ? { ...u, projectCount: merged } : u;
  });
}

export function mergeUserLanguages(
  users: AdminUser[],
  sources: {
    profiles: { id: string; preferred_lang: string | null }[];
    contractorApps?: { email: string | null; lang: string | null }[];
  },
): AdminUser[] {
  const byId = new Map<string, 'en' | 'fr'>();
  for (const row of sources.profiles) {
    if (!row.id) continue;
    const raw = (row.preferred_lang ?? '').trim().toLowerCase();
    if (raw.startsWith('fr')) byId.set(row.id, 'fr');
    else if (raw.startsWith('en')) byId.set(row.id, 'en');
  }

  const frAppEmails = new Set<string>();
  for (const app of sources.contractorApps ?? []) {
    const email = (app.email ?? '').trim().toLowerCase();
    const raw = (app.lang ?? '').trim().toLowerCase();
    if (email && raw.startsWith('fr')) frAppEmails.add(email);
  }

  return users.map(u => {
    const explicit = byId.get(u.id);
    if (explicit) return { ...u, preferredLang: explicit };
    const emailKey = u.email.trim().toLowerCase();
    if (emailKey && frAppEmails.has(emailKey)) return { ...u, preferredLang: 'fr' };
    return { ...u, preferredLang: 'en' };
  });
}

export function mergeUserGenders(
  users: AdminUser[],
  profiles: { id: string; gender: string | null }[],
): AdminUser[] {
  const byId = new Map<string, SignupGender>();
  for (const row of profiles) {
    if (!row.id) continue;
    const parsed = signupGenderOf(row.gender);
    if (parsed) byId.set(row.id, parsed);
  }
  return users.map(u => {
    const gender = byId.get(u.id) ?? null;
    return gender ? { ...u, gender } : u;
  });
}

export function mergeUserBroadcastDeliveries(
  users: AdminUser[],
  deliveries: { user_id: string | null; subject: string | null; created_at: string | null }[],
): AdminUser[] {
  const latest = new Map<string, { at: string; subject: string | null }>();
  for (const row of deliveries) {
    if (!row.user_id || !row.created_at) continue;
    const prev = latest.get(row.user_id);
    if (!prev || Date.parse(row.created_at) > Date.parse(prev.at)) {
      latest.set(row.user_id, { at: row.created_at, subject: row.subject ?? null });
    }
  }
  return users.map(u => {
    const hit = latest.get(u.id);
    return hit ? { ...u, lastEmailedAt: hit.at, lastEmailedSubject: hit.subject } : u;
  });
}

const LIFECYCLE_STATUS_RANK: Record<string, number> = {
  active: 4,
  completed: 3,
  exited: 2,
  suppressed: 1,
};

export function mergeUserLifecycleStatus(
  users: AdminUser[],
  enrollments: { email: string | null; status: string | null }[],
): AdminUser[] {
  const bestByEmail = new Map<string, 'active' | 'completed' | 'exited' | 'suppressed'>();
  for (const row of enrollments) {
    const email = (row.email ?? '').trim().toLowerCase();
    const status = (row.status ?? '').trim().toLowerCase();
    if (!email || !(status in LIFECYCLE_STATUS_RANK)) continue;
    const prev = bestByEmail.get(email);
    if (!prev || LIFECYCLE_STATUS_RANK[status] > LIFECYCLE_STATUS_RANK[prev]) {
      bestByEmail.set(email, status as 'active' | 'completed' | 'exited' | 'suppressed');
    }
  }
  return users.map(u => {
    const emailKey = u.email.trim().toLowerCase();
    const status = emailKey ? (bestByEmail.get(emailKey) ?? null) : null;
    return {
      ...u,
      inLifecycleFlow: status !== null,
      lifecycleFlowStatus: status,
    };
  });
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const [rpcRes, ownedRes, invitesRes, viewersRes, profilesRes, gendersRes, phonesRes, appsRes, deliveriesRes, lifecycleRes] = await Promise.all([
    supabase.rpc('admin_list_users'),
    // Include owned projects plus accepted contractor invites & project viewers so
    // contractors or invited Homeowners on a live build are not misclassified as
    // "No projects". Best-effort: if any auxiliary read fails, RPC count still applies.
    supabase.from('projects').select('id, user_id'),
    supabase.from('contractor_invites').select('project_id, contractor_id').eq('status', 'accepted'),
    supabase.from('project_viewers').select('project_id, user_id').not('user_id', 'is', null),
    supabase.from('profiles').select('id, preferred_lang'),
    // Separate best-effort read so preferred_lang still loads even before the
    // profiles.gender migration (20261130000000_profile_gender.sql) is applied.
    supabase.from('profiles').select('id, gender'),
    // Separate best-effort read of profiles.phone for instant WhatsApp CRM lookup.
    supabase.from('profiles').select('id, phone'),
    supabase.from('contractor_applications').select('email, lang'),
    // Separate best-effort read of recent broadcast deliveries (20261201000100).
    supabase
      .from('admin_broadcast_deliveries')
      .select('user_id, subject, created_at')
      .eq('status', 'sent')
      .order('created_at', { ascending: false })
      .limit(2000),
    // Separate best-effort read of 7-day lifecycle enrollments so admins can see and filter
    // who is already in (or missing from) the automated communication workflow.
    supabase
      .from('lifecycle_enrollments')
      .select('email, status')
      .limit(5000),
  ]);
  if (rpcRes.error) throw rpcRes.error;

  const base = ((rpcRes.data ?? []) as Row[]).map(r => ({
    id:        s(r.id),
    email:     s(r.email),
    fullName:  s(r.full_name),
    country:   s(r.country),
    roles:     s(r.roles),
    tier:      typeof r.tier === 'string' && r.tier ? r.tier : null,
    projectCount: Number(r.project_count ?? 0) || 0,
    createdAt: s(r.created_at),
    provisionedBy: s(r.provisioned_by) || null,
    mustChangePassword: r.must_change_password === true,
    lastSignInAt: s(r.last_sign_in_at) || null,
  }));

  const withCounts = mergeUserProjectCounts(base, {
    owned: ownedRes.error ? [] : ((ownedRes.data ?? []) as { id: string; user_id: string | null }[]),
    invites: invitesRes.error ? [] : ((invitesRes.data ?? []) as { project_id: string | null; contractor_id: string | null }[]),
    viewers: viewersRes.error ? [] : ((viewersRes.data ?? []) as { project_id: string | null; user_id: string | null }[]),
  });

  const phoneRows = phonesRes.error
    ? []
    : ((phonesRes.data ?? []) as { id: string; phone?: string | null }[]);
  const phoneById = new Map<string, string>();
  for (const row of phoneRows) {
    const ph = typeof row.phone === 'string' ? row.phone.trim() : '';
    if (row.id && ph) phoneById.set(row.id, ph);
  }

  const withLangs = mergeUserLanguages(withCounts, {
    profiles: profilesRes.error ? [] : ((profilesRes.data ?? []) as { id: string; preferred_lang: string | null }[]),
    contractorApps: appsRes.error ? [] : ((appsRes.data ?? []) as { email: string | null; lang: string | null }[]),
  }).map(u => {
    const phone = phoneById.get(u.id) ?? null;
    return phone ? { ...u, phone } : u;
  });

  const withGenders = mergeUserGenders(
    withLangs,
    gendersRes.error ? [] : ((gendersRes.data ?? []) as { id: string; gender: string | null }[]),
  );

  const withDeliveries = mergeUserBroadcastDeliveries(
    withGenders,
    deliveriesRes.error
      ? []
      : ((deliveriesRes.data ?? []) as { user_id: string | null; subject: string | null; created_at: string | null }[]),
  );

  return mergeUserLifecycleStatus(
    withDeliveries,
    lifecycleRes.error
      ? []
      : ((lifecycleRes.data ?? []) as { email: string | null; status: string | null }[]),
  );
}

/**
 * Delete an account and everything that cascades from it. The guards live in
 * `admin_delete_user()` (migration 035), not here: refusing self-deletion and the last
 * admin has to hold whoever calls it, not just this screen.
 *
 * Returns how many projects were destroyed, so the UI can report what actually happened
 * rather than what it predicted.
 */
export async function deleteUser(userId: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_delete_user', { p_user_id: userId });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return Number((row as Record<string, unknown> | null)?.deleted_projects ?? 0);
}

/** id → { name, email }, for screens that show a project's owner. */
export async function ownerLookup(): Promise<Map<string, { name: string; email: string; roles: string }>> {
  const users = await listAdminUsers();
  // Roles come through now (2 Nov 2026). They were already loaded and then dropped
  // here, so a project's owner was a name with no indication of WHAT they are. Philip
  // hit that on the Projects list: an August client account that had since been given
  // the contractor role read as two different people.
  return new Map(users.map(u => [u.id, { name: u.fullName, email: u.email, roles: u.roles }]));
}
