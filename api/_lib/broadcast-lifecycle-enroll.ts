import { enrollForEvent } from './lifecycle.js';

export interface BroadcastLifecycleRecipient {
  id: string;
  email: string;
  fullName: string;
  lang: 'en' | 'fr';
  phone?: string | null;
}

export interface BroadcastLifecycleOutcome {
  enrolled: number;
  skipped: number;
}

type Svc = { from: (t: string) => any; rpc: (name: string, args: Record<string, unknown>) => any };

/**
 * Enrolls recipients who just received a reactivation broadcast into the 7-day
 * automated follow-up sequence matching their current Groundwork state.
 *
 * The broadcast email itself counts as Step 1 (`initial_email_sent: true`), so
 * eligible users start at Step 2 (+24h) and progress through Day 7 without
 * receiving a duplicate Day-0 email.
 *
 * Rules:
 * - Admin / verifier accounts are never enrolled.
 * - Contractors without onboarding -> `cs_signup` (user_signup).
 * - Contractors with `client_intent = 'no_client'` -> skipped.
 * - Onboarded contractors with 0 active/draft projects -> `cs_onboarded`.
 * - Onboarded contractors with an active/draft project lacking a client viewer -> `cs_project`.
 * - Homeowners with 0 active/draft projects (and not already an accepted viewer) -> `cl_signup`.
 * - Homeowners with an active/draft project lacking any pending/accepted contractor invite -> `cl_project`.
 * - Already-connected users or users already enrolled in the same sequence -> skipped (idempotent).
 */
export async function enrollBroadcastRecipientsIntoLifecycle(
  svc: Svc,
  recipients: BroadcastLifecycleRecipient[],
  subject: string,
  now = new Date(),
): Promise<BroadcastLifecycleOutcome> {
  if (recipients.length === 0) return { enrolled: 0, skipped: 0 };

  const ids = recipients.map(r => r.id);
  const recipientEmails = [...new Set(recipients.map(r => r.email.trim().toLowerCase()).filter(Boolean))];

  const [rolesRes, onboardingRes, ownedProjectsRes, viewerRes, contractorInvitesRes, pendingViewerByEmailRes, pendingContractorInviteByEmailRes] = await Promise.all([
    svc.from('user_roles').select('user_id, role').in('user_id', ids),
    svc.from('contractor_onboarding').select('user_id, client_intent').in('user_id', ids),
    svc.from('projects').select('id, user_id, name, status').in('user_id', ids).in('status', ['active', 'draft']).order('created_at', { ascending: false }),
    svc.from('project_viewers').select('user_id, project_id, is_client, accepted_at, revoked_at').in('user_id', ids).is('revoked_at', null),
    svc.from('contractor_invites').select('contractor_user_id, project_id, status, is_primary').in('contractor_user_id', ids).eq('status', 'accepted'),
    recipientEmails.length > 0
      ? svc.from('project_viewers').select('email, is_client, revoked_at').in('email', recipientEmails).eq('is_client', true).is('revoked_at', null)
      : Promise.resolve({ data: [] }),
    recipientEmails.length > 0
      ? svc.from('contractor_invites').select('email, status').in('email', recipientEmails).in('status', ['pending', 'accepted'])
      : Promise.resolve({ data: [] }),
  ]);

  const rolesByUser = new Map<string, Set<string>>();
  for (const row of (rolesRes.data ?? []) as { user_id?: string; role?: string }[]) {
    if (!row.user_id || !row.role) continue;
    let set = rolesByUser.get(row.user_id);
    if (!set) { set = new Set(); rolesByUser.set(row.user_id, set); }
    set.add(String(row.role));
  }

  const onboardingByUser = new Map<string, string | null>();
  for (const row of (onboardingRes.data ?? []) as { user_id?: string; client_intent?: string | null }[]) {
    if (row.user_id) onboardingByUser.set(row.user_id, row.client_intent ?? null);
  }

  const ownedByUser = new Map<string, { id: string; name: string }[]>();
  const ownedProjectIds: string[] = [];
  for (const row of (ownedProjectsRes.data ?? []) as { id?: string; user_id?: string; name?: string }[]) {
    if (!row.id || !row.user_id) continue;
    ownedProjectIds.push(row.id);
    const list = ownedByUser.get(row.user_id) ?? [];
    list.push({ id: row.id, name: row.name ?? '' });
    ownedByUser.set(row.user_id, list);
  }

  const acceptedViewerUsers = new Set<string>();
  for (const row of (viewerRes.data ?? []) as { user_id?: string; accepted_at?: string | null }[]) {
    if (row.user_id && row.accepted_at) acceptedViewerUsers.add(row.user_id);
  }
  const invitedViewerEmails = new Set<string>();
  for (const row of (pendingViewerByEmailRes.data ?? []) as { email?: string | null }[]) {
    const email = (row.email ?? '').trim().toLowerCase();
    if (email) invitedViewerEmails.add(email);
  }
  const invitedContractorEmails = new Set<string>();
  for (const row of (pendingContractorInviteByEmailRes.data ?? []) as { email?: string | null }[]) {
    const email = (row.email ?? '').trim().toLowerCase();
    if (email) invitedContractorEmails.add(email);
  }

  const primaryProjectsByContractor = new Map<string, Set<string>>();
  const contractorHasAcceptedProject = new Set<string>();
  for (const row of (contractorInvitesRes.data ?? []) as { contractor_user_id?: string; project_id?: string; is_primary?: boolean }[]) {
    if (!row.contractor_user_id || !row.project_id) continue;
    contractorHasAcceptedProject.add(row.contractor_user_id);
    if (row.is_primary) {
      let set = primaryProjectsByContractor.get(row.contractor_user_id);
      if (!set) { set = new Set(); primaryProjectsByContractor.set(row.contractor_user_id, set); }
      set.add(row.project_id);
    }
  }

  // Check which owned projects already have a pending/accepted contractor invite or a client viewer.
  const projectsWithContractor = new Set<string>();
  const projectsWithClientViewer = new Set<string>();
  if (ownedProjectIds.length > 0) {
    const [projInvitesRes, projViewersRes] = await Promise.all([
      svc.from('contractor_invites').select('project_id, status').in('project_id', ownedProjectIds).in('status', ['pending', 'accepted']),
      svc.from('project_viewers').select('project_id, is_client, revoked_at').in('project_id', ownedProjectIds).eq('is_client', true).is('revoked_at', null),
    ]);
    for (const row of (projInvitesRes.data ?? []) as { project_id?: string }[]) {
      if (row.project_id) projectsWithContractor.add(row.project_id);
    }
    for (const row of (projViewersRes.data ?? []) as { project_id?: string }[]) {
      if (row.project_id) projectsWithClientViewer.add(row.project_id);
    }
  }

  let enrolled = 0;
  let skipped = 0;

  for (const rec of recipients) {
    const roles = rolesByUser.get(rec.id) ?? new Set<string>();
    if (roles.has('admin') || roles.has('verifier')) {
      skipped++;
      continue;
    }

    const isContractor = roles.has('contractor');
    const person = {
      email: rec.email,
      fullName: rec.fullName || null,
      lang: rec.lang,
      phone: rec.phone ?? null,
    };
    const owned = ownedByUser.get(rec.id) ?? [];

    let event: string | null = null;
    let fields: Record<string, unknown> = {};

    if (isContractor) {
      const hasOnboarding = onboardingByUser.has(rec.id);
      const clientIntent = onboardingByUser.get(rec.id) ?? null;
      const emailKey = rec.email.trim().toLowerCase();

      if (invitedContractorEmails.has(emailKey)) {
        skipped++;
        continue;
      } else if (!hasOnboarding) {
        event = 'user_signup';
        fields = {
          user_id: rec.id,
          user_role: 'contractor',
          entry_source: 'independent_signup',
          initial_email_sent: true,
          initial_email_subject: subject,
        };
      } else if (clientIntent === 'no_client') {
        skipped++;
        continue;
      } else if (owned.length === 0 && !contractorHasAcceptedProject.has(rec.id)) {
        event = 'contractor_onboarding_completed';
        fields = {
          user_id: rec.id,
          user_role: 'contractor',
          entry_source: 'independent_signup',
          initial_email_sent: true,
          initial_email_subject: subject,
        };
      } else {
        const primarySet = primaryProjectsByContractor.get(rec.id) ?? new Set<string>();
        const needsClient = owned.find(p => primarySet.has(p.id) && !projectsWithClientViewer.has(p.id));
        if (!needsClient) {
          skipped++;
          continue;
        }
        event = 'project_created';
        fields = {
          user_id: rec.id,
          project_id: needsClient.id,
          project_name: needsClient.name,
          user_role: 'contractor',
          entry_source: 'independent_signup',
          initial_email_sent: true,
          initial_email_subject: subject,
        };
      }
    } else {
      const emailKey = rec.email.trim().toLowerCase();
      if (owned.length === 0 && !acceptedViewerUsers.has(rec.id) && !invitedViewerEmails.has(emailKey) && !contractorHasAcceptedProject.has(rec.id)) {
        event = 'user_signup';
        fields = {
          user_id: rec.id,
          user_role: 'client',
          entry_source: 'independent_signup',
          initial_email_sent: true,
          initial_email_subject: subject,
        };
      } else {
        const needsContractor = owned.find(p => !projectsWithContractor.has(p.id) && !projectsWithClientViewer.has(p.id));
        if (!needsContractor) {
          skipped++;
          continue;
        }
        event = 'project_created';
        fields = {
          user_id: rec.id,
          project_id: needsContractor.id,
          project_name: needsContractor.name,
          user_role: 'client',
          entry_source: 'independent_signup',
          initial_email_sent: true,
          initial_email_subject: subject,
        };
      }
    }

    if (!event) {
      skipped++;
      continue;
    }

    const res = await enrollForEvent(svc, event, person, fields, now, { skipImmediateRun: true });
    if (res.enrolled > 0) enrolled++;
    else skipped++;
  }

  return { enrolled, skipped };
}
