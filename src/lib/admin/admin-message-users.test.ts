import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  filterAdminUsers,
  isEmailedWithinHours,
  matchesJoinedDateRange,
  parseEmailExclusionList,
  summarizeUserLanguages,
  summarizeUserLifecycle,
  summarizeUserProjects,
  summarizeUserRoles,
} from './user-directory-filter';
import {
  mergeUserBroadcastDeliveries,
  mergeUserGenders,
  mergeUserLanguages,
  mergeUserLifecycleStatus,
  mergeUserProjectCounts,
  type AdminUser,
} from '@/lib/supabase/admin-users';
import {
  adminBroadcastHtml,
  adminBroadcastText,
  firstNameOf,
  resolveBroadcastActionUrl,
  resolveBroadcastImageUrl,
} from '@/lib/email/admin-broadcast-html';
import { enrollBroadcastRecipientsIntoLifecycle } from '../../../api/_lib/broadcast-lifecycle-enroll';

const ROOT = resolve(__dirname, '..', '..', '..');

const SAMPLE_USERS = [
  { id: '11111111-1111-4111-8111-111111111111', email: 'kenno@example.cm', fullName: 'Kenno Jean', roles: '', country: 'CM', projectCount: 0, createdAt: '2026-11-25T10:00:00Z' },
  { id: '22222222-2222-4222-8222-222222222222', email: 'amara@example.com', fullName: 'Amara Builder', roles: 'contractor', country: 'CM', projectCount: 0, createdAt: '2026-08-15T10:00:00Z' },
  { id: '33333333-3333-4333-8333-333333333333', email: 'grace@example.com', fullName: 'Grace Owner', roles: '', country: 'US', projectCount: 2, createdAt: '2026-09-10T10:00:00Z' },
  { id: '44444444-4444-4444-8444-444444444444', email: 'ruth@tryjalla.com', fullName: 'Ruth Ijoma', roles: 'admin', country: 'NG', projectCount: 1, createdAt: '2026-08-01T10:00:00Z' },
];

describe('admin user directory filters', () => {
  it('summarizes users with and without projects accurately', () => {
    expect(summarizeUserProjects(SAMPLE_USERS)).toEqual({
      total: 4,
      withProjects: 2,
      withoutProjects: 2,
    });
  });

  it('filters to users without projects and with projects', () => {
    const noProjects = filterAdminUsers(SAMPLE_USERS, {
      query: '',
      projectFilter: 'no_projects',
      roleFilter: 'all',
    });
    expect(noProjects.map(u => u.email)).toEqual(['kenno@example.cm', 'amara@example.com']);

    const hasProjects = filterAdminUsers(SAMPLE_USERS, {
      query: '',
      projectFilter: 'has_projects',
      roleFilter: 'all',
    });
    expect(hasProjects.map(u => u.email)).toEqual(['grace@example.com', 'ruth@tryjalla.com']);
  });

  it('combines project filter, role filter, and search query', () => {
    const homeownersWithoutProjects = filterAdminUsers(SAMPLE_USERS, {
      query: '',
      projectFilter: 'no_projects',
      roleFilter: 'client',
    });
    expect(homeownersWithoutProjects.map(u => u.email)).toEqual(['kenno@example.cm']);

    const searchContractors = filterAdminUsers(SAMPLE_USERS, {
      query: 'amara',
      projectFilter: 'no_projects',
      roleFilter: 'contractor',
    });
    expect(searchContractors.map(u => u.email)).toEqual(['amara@example.com']);
  });

  it('filters by joined date so active 7-day sequence signups can be excluded', () => {
    const nowMs = Date.parse('2026-11-27T12:00:00Z');
    const olderNoProjects = filterAdminUsers(SAMPLE_USERS, {
      query: '',
      projectFilter: 'no_projects',
      roleFilter: 'all',
      joinedFilter: 'older_than_7d',
      nowMs,
    });
    expect(olderNoProjects.map(u => u.email)).toEqual(['amara@example.com']);

    const recentOnly = filterAdminUsers(SAMPLE_USERS, {
      query: '',
      projectFilter: 'no_projects',
      roleFilter: 'all',
      joinedFilter: 'last_7d',
      nowMs,
    });
    expect(recentOnly.map(u => u.email)).toEqual(['kenno@example.cm']);
  });

  it('counts accepted contractor invites and project viewers as active projects', () => {
    const base: AdminUser[] = SAMPLE_USERS.map(u => ({
      ...u,
      tier: null,
      provisionedBy: null,
      mustChangePassword: false,
      lastSignInAt: null,
    }));
    const merged = mergeUserProjectCounts(base, {
      owned: [{ id: 'proj-1', user_id: '33333333-3333-4333-8333-333333333333' }],
      invites: [{ project_id: 'proj-1', contractor_id: '22222222-2222-4222-8222-222222222222' }],
      viewers: [
        { project_id: 'proj-1', user_id: '22222222-2222-4222-8222-222222222222' },
        { project_id: 'proj-2', user_id: '11111111-1111-4111-8111-111111111111' },
      ],
    });
    // Amara has 1 distinct project across invite + viewer; Kenno gained 1 viewer project; Grace keeps RPC count 2
    expect(merged.find(u => u.email === 'amara@example.com')?.projectCount).toBe(1);
    expect(merged.find(u => u.email === 'kenno@example.cm')?.projectCount).toBe(1);
    expect(merged.find(u => u.email === 'grace@example.com')?.projectCount).toBe(2);
  });

  it('filters by language (French vs English) combined with project and role filters', () => {
    const withLangs = [
      { ...SAMPLE_USERS[0], preferredLang: 'fr' as const },
      { ...SAMPLE_USERS[1], preferredLang: 'fr' as const },
      { ...SAMPLE_USERS[2], preferredLang: 'en' as const },
      { ...SAMPLE_USERS[3], preferredLang: 'en' as const },
    ];
    expect(summarizeUserLanguages(withLangs)).toEqual({ total: 4, english: 2, french: 2 });
    expect(summarizeUserRoles(withLangs)).toEqual({ total: 4, homeowners: 2, contractors: 1, admins: 1 });

    const frenchContractorsNoProjects = filterAdminUsers(withLangs, {
      query: '',
      projectFilter: 'no_projects',
      roleFilter: 'contractor',
      languageFilter: 'fr',
    });
    expect(frenchContractorsNoProjects.map(u => u.email)).toEqual(['amara@example.com']);

    const englishWithProjects = filterAdminUsers(withLangs, {
      query: '',
      projectFilter: 'has_projects',
      roleFilter: 'all',
      languageFilter: 'en',
    });
    expect(englishWithProjects.map(u => u.email)).toEqual(['grace@example.com', 'ruth@tryjalla.com']);
  });

  it('merges profiles.preferred_lang and French partner applications into AdminUser.preferredLang', () => {
    const base: AdminUser[] = SAMPLE_USERS.map(u => ({
      ...u,
      tier: null,
      provisionedBy: null,
      mustChangePassword: false,
      lastSignInAt: null,
    }));
    const merged = mergeUserLanguages(base, {
      profiles: [
        { id: '11111111-1111-4111-8111-111111111111', preferred_lang: 'fr' },
        { id: '33333333-3333-4333-8333-333333333333', preferred_lang: 'en' },
      ],
      contractorApps: [
        { email: 'AMARA@example.com', lang: 'fr' },
      ],
    });
    expect(merged.find(u => u.email === 'kenno@example.cm')?.preferredLang).toBe('fr');
    expect(merged.find(u => u.email === 'amara@example.com')?.preferredLang).toBe('fr');
    expect(merged.find(u => u.email === 'grace@example.com')?.preferredLang).toBe('en');
    expect(merged.find(u => u.email === 'ruth@tryjalla.com')?.preferredLang).toBe('en');
  });

  it('merges profiles.gender safely and keeps the gender query separate from preferred_lang', () => {
    const base: AdminUser[] = SAMPLE_USERS.map(u => ({
      ...u,
      tier: null,
      provisionedBy: null,
      mustChangePassword: false,
      lastSignInAt: null,
    }));
    const merged = mergeUserGenders(base, [
      { id: '11111111-1111-4111-8111-111111111111', gender: 'male' },
      { id: '33333333-3333-4333-8333-333333333333', gender: 'female' },
      { id: '44444444-4444-4444-8444-444444444444', gender: 'invalid_value' },
    ]);
    expect(merged.find(u => u.email === 'kenno@example.cm')?.gender).toBe('male');
    expect(merged.find(u => u.email === 'grace@example.com')?.gender).toBe('female');
    expect(merged.find(u => u.email === 'ruth@tryjalla.com')?.gender).toBeUndefined();

    const adminUsersSrc = readFileSync(join(ROOT, 'src/lib/supabase/admin-users.ts'), 'utf8');
    expect(adminUsersSrc).toContain("supabase.from('profiles').select('id, preferred_lang')");
    expect(adminUsersSrc).toContain("supabase.from('profiles').select('id, gender')");

    const migration = readFileSync(join(ROOT, 'supabase/migrations/20261130000000_profile_gender.sql'), 'utf8');
    expect(migration).toContain("ADD COLUMN IF NOT EXISTS gender text");
    expect(migration).toContain("IN ('male', 'female', 'prefer_not_to_say')");
    expect(migration).toContain("v_gender := LOWER(NULLIF(TRIM(meta->>'gender'), ''))");
  });

  it('never leaks selections outside the active filter on /admin/users and warns on language mismatch in modal', () => {
    const src = readFileSync(join(ROOT, 'src/app/routes/admin/users.tsx'), 'utf8');
    const modal = readFileSync(join(ROOT, 'src/components/admin/AdminMessageUsersModal.tsx'), 'utf8');
    const preview = readFileSync(join(ROOT, 'src/components/admin/PersonPreview.tsx'), 'utf8');
    expect(src).toContain('filtered.filter(u => selectedIds.has(u.id))');
    expect(src).toContain('setProjectFilterState(next);\n    setSelectedIds(new Set());');
    expect(src).toContain('setLanguageFilterState(next);\n    setSelectedIds(new Set());');
    expect(src).toContain('data-filter="language"');
    expect(src).toContain('data-user-gender={u.gender}');
    expect(src).not.toContain('setSelectedIds(new Set(filtered.map(u => u.id)))');
    expect(modal).toContain('data-language-mismatch-warning');
    expect(modal).toContain('data-action="filter-matching-language"');
    expect(modal).toContain('data-modal-role-filter');
    expect(modal).toContain('data-modal-lang-filter');
    expect(modal).toContain('data-exclude-projects-toggle');
    expect(modal).toContain('data-exclude-recent-toggle');
    expect(modal).toContain('data-exclude-emailed-toggle');
    expect(modal).toContain('data-exclude-emails-input');
    expect(modal).toContain('data-action="keep-failed-only"');
    expect(preview).toContain('formatGenderLabel(a.gender, lang)');
  });

  it('parses pasted email exclusion lists and merges broadcast delivery timestamps', () => {
    const excluded = parseEmailExclusionList(
      '• TERRABRICK@gmail.com — resend_429\nnguimfack@gmail.com, diana@yahoo.com',
    );
    expect([...excluded].sort()).toEqual(['diana@yahoo.com', 'nguimfack@gmail.com', 'terrabrick@gmail.com']);

    const base: AdminUser[] = SAMPLE_USERS.map(u => ({
      ...u,
      tier: null,
      provisionedBy: null,
      mustChangePassword: false,
      lastSignInAt: null,
    }));
    const merged = mergeUserBroadcastDeliveries(base, [
      { user_id: '11111111-1111-4111-8111-111111111111', subject: 'Old', created_at: '2026-11-29T10:00:00Z' },
      { user_id: '11111111-1111-4111-8111-111111111111', subject: 'Dec 1 FR', created_at: '2026-12-01T02:00:00Z' },
    ]);
    const kenno = merged.find(u => u.email === 'kenno@example.cm');
    expect(kenno?.lastEmailedSubject).toBe('Dec 1 FR');
    expect(isEmailedWithinHours(kenno?.lastEmailedAt, 24, Date.parse('2026-12-01T10:00:00Z'))).toBe(true);
    expect(isEmailedWithinHours(kenno?.lastEmailedAt, 24, Date.parse('2026-12-03T10:00:00Z'))).toBe(false);
  });

  it('filters users by custom join date range (inclusive) and 7-day lifecycle enrollment status', () => {
    expect(matchesJoinedDateRange('2026-08-15T14:00:00Z', '2026-08-01', '2026-08-31')).toBe(true);
    expect(matchesJoinedDateRange('2026-09-01T00:00:00Z', '2026-08-01', '2026-08-31')).toBe(false);
    expect(matchesJoinedDateRange('2026-08-01T00:00:00Z', '2026-08-01', '')).toBe(true);

    const cohort: AdminUser[] = [
      { id: 'u1', email: 'aug@example.cm', fullName: 'Aug User', country: 'CM', roles: '', tier: null, projectCount: 0, createdAt: '2026-08-15T10:00:00Z', provisionedBy: null, mustChangePassword: false, lastSignInAt: null },
      { id: 'u2', email: 'sep@example.cm', fullName: 'Sep User', country: 'CM', roles: 'contractor', tier: null, projectCount: 0, createdAt: '2026-09-20T10:00:00Z', provisionedBy: null, mustChangePassword: false, lastSignInAt: null },
      { id: 'u3', email: 'nov@example.cm', fullName: 'Nov User', country: 'CM', roles: '', tier: null, projectCount: 0, createdAt: '2026-11-25T10:00:00Z', provisionedBy: null, mustChangePassword: false, lastSignInAt: null },
    ];
    const withLifecycle = mergeUserLifecycleStatus(cohort, [
      { email: 'nov@example.cm', status: 'active' },
      { email: 'nov@example.cm', status: 'exited' },
    ]);
    expect(summarizeUserLifecycle(withLifecycle)).toEqual({ total: 3, enrolled: 1, notEnrolled: 2 });
    expect(withLifecycle.find(u => u.id === 'u3')?.lifecycleFlowStatus).toBe('active');

    const augToSep = filterAdminUsers(withLifecycle, {
      query: '',
      projectFilter: 'all',
      roleFilter: 'all',
      joinedFilter: 'custom_range',
      joinedFrom: '2026-08-01',
      joinedTo: '2026-09-30',
    });
    expect(augToSep.map(u => u.id)).toEqual(['u1', 'u2']);

    const notInFlow = filterAdminUsers(withLifecycle, {
      query: '',
      projectFilter: 'all',
      roleFilter: 'all',
      lifecycleFilter: 'not_enrolled',
    });
    expect(notInFlow.map(u => u.id)).toEqual(['u1', 'u2']);
  });
});

describe('admin broadcast email template', () => {
  it('extracts first names safely with bilingual fallbacks', () => {
    expect(firstNameOf('Kenno Jean', 'fr')).toBe('Kenno');
    expect(firstNameOf('   ', 'en')).toBe('there');
    expect(firstNameOf('', 'fr')).toBe('cher membre');
  });

  it('rejects unsafe CTA URLs while allowing Groundwork routes and https URLs', () => {
    expect(resolveBroadcastActionUrl('/projects/new')).toMatch(/\/projects\/new$/);
    expect(resolveBroadcastActionUrl('https://www.tryjalla.com/projects/new')).toBe('https://www.tryjalla.com/projects/new');
    expect(resolveBroadcastActionUrl('javascript:alert(1)')).toBeNull();
    expect(resolveBroadcastActionUrl('//evil.example/phish')).toBeNull();
    expect(resolveBroadcastActionUrl('http://insecure.example')).toBeNull();
  });

  it('renders branded Groundwork green HTML, escapes user input, and interpolates {{name}}', () => {
    const html = adminBroadcastHtml({
      recipientName: 'Kenno Jean',
      body: 'Bonjour {{name}},\n\nTest <script>alert(1)</script> & follow-up.',
      lang: 'fr',
      actionLabel: 'Activer mon projet',
      actionPath: '/projects/new',
    });

    expect(html).toContain('lang="fr"');
    expect(html).toContain('#122d2b');
    expect(html).toContain('#006b5e');
    expect(html).toContain('Bonjour Kenno,');
    // Should not duplicate the automatic greeting when {{name}} was used
    expect(html.match(/Bonjour Kenno,/g)?.length).toBe(1);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; follow-up.');
    expect(html).toContain('Activer mon projet');
  });

  it('produces a clean plain-text fallback with automatic greeting when {{name}} is absent', () => {
    const text = adminBroadcastText({
      recipientName: 'Grace Owner',
      body: 'Your account is ready.',
      lang: 'en',
      actionLabel: 'Activate your project',
      actionPath: '/projects/new',
    });
    expect(text).toContain('Hi Grace,');
    expect(text).toContain('Your account is ready.');
    expect(text).toContain('Activate your project:');
  });
});

// ── Handler unit tests (mocked Supabase & Resend) ──────────────────────────
const requireUserMock = vi.fn();
const getSupabaseAdminMock = vi.fn();
const sendViaResendMock = vi.fn();

vi.mock('../../../api/_lib/stripe.js', () => ({
  requireUser: (...args: unknown[]) => requireUserMock(...args),
  getSupabaseAdmin: (...args: unknown[]) => getSupabaseAdminMock(...args),
}));

vi.mock('../../../api/_lib/resend-send.js', () => ({
  sendViaResend: (...args: unknown[]) => sendViaResendMock(...args),
}));

function makeRes() {
  const out = { statusCode: 200, body: null as unknown };
  return {
    out,
    status(code: number) { out.statusCode = code; return this; },
    json(payload: unknown) { out.body = payload; return this; },
  };
}

describe('api/_handlers/admin-message-users', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is wired into api/events.ts and dev-invitation-api.ts', () => {
    const events = readFileSync(join(ROOT, 'api/events.ts'), 'utf8');
    expect(events).toMatch(/'admin-message-users':\s*adminMessageUsers/);
    const devMw = readFileSync(join(ROOT, 'scripts/dev-invitation-api.ts'), 'utf8');
    expect(devMw).toContain('admin-message-users');
  });

  it('rejects unauthenticated and non-admin callers', async () => {
    const { handler } = await import('../../../api/_handlers/admin-message-users');

    requireUserMock.mockResolvedValueOnce(null);
    const res401 = makeRes();
    await handler({ method: 'POST', headers: {}, body: {} }, res401);
    expect(res401.out.statusCode).toBe(401);

    requireUserMock.mockResolvedValueOnce({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    getSupabaseAdminMock.mockReturnValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      }),
    });
    const res404 = makeRes();
    await handler({ method: 'POST', headers: {}, body: {} }, res404);
    expect(res404.out.statusCode).toBe(404);
  });

  it('resolves recipients by userIds on the server and sends branded emails via Resend', async () => {
    const { handler } = await import('../../../api/_handlers/admin-message-users');

    requireUserMock.mockResolvedValueOnce({ id: '44444444-4444-4444-8444-444444444444' });
    getSupabaseAdminMock.mockReturnValueOnce({
      from: (table: string) => {
        if (table === 'user_roles') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { role: 'admin' } }),
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: '11111111-1111-4111-8111-111111111111', email: 'kenno@example.cm', full_name: 'Kenno Jean' },
                { id: '22222222-2222-4222-8222-222222222222', email: 'amara@example.com', full_name: 'Amara Builder' },
              ],
            }),
          }),
        };
      },
      auth: { admin: { getUserById: vi.fn() } },
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    sendViaResendMock
      .mockResolvedValueOnce({ ok: true, attempts: 1, messageId: 're_1' })
      .mockResolvedValueOnce({ ok: false, attempts: 1, error: 'resend_422: invalid' });

    const res = makeRes();
    await handler({
      method: 'POST',
      headers: {},
      body: {
        userIds: [
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222',
        ],
        subject: 'Activez votre projet',
        message: 'Votre espace Groundwork vous attend.',
        lang: 'fr',
        includeActionLink: true,
        actionLabel: 'Activer mon projet',
        actionPath: '/projects/new',
      },
    }, res);

    expect(res.out.statusCode).toBe(200);
    expect(res.out.body).toMatchObject({
      ok: false,
      sent: 1,
      failed: 1,
      skipped: 0,
      quotaExceeded: false,
      sentRecipients: [{ id: '11111111-1111-4111-8111-111111111111', email: 'kenno@example.cm', fullName: 'Kenno Jean' }],
      failedRecipients: [{ id: '22222222-2222-4222-8222-222222222222', email: 'amara@example.com', fullName: 'Amara Builder', error: 'resend_422: invalid' }],
      failures: [{ email: 'amara@example.com', error: 'resend_422: invalid' }],
    });
    expect(sendViaResendMock).toHaveBeenCalledTimes(2);
    expect(sendViaResendMock.mock.calls[0][0].to).toBe('kenno@example.cm');
    expect(sendViaResendMock.mock.calls[0][0].html).toContain('Bonjour Kenno,');
  });

  it('stops sending immediately when Resend daily_quota_exceeded is hit and separates sent vs failed recipients', async () => {
    const { handler } = await import('../../../api/_handlers/admin-message-users');

    requireUserMock.mockResolvedValueOnce({ id: '44444444-4444-4444-8444-444444444444' });
    getSupabaseAdminMock.mockReturnValueOnce({
      from: (table: string) => {
        if (table === 'user_roles') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { role: 'admin' } }),
                }),
              }),
            }),
          };
        }
        if (table === 'admin_broadcast_deliveries') {
          return { insert: vi.fn().mockResolvedValue({ error: null }) };
        }
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: '11111111-1111-4111-8111-111111111111', email: 'one@example.cm', full_name: 'One' },
                { id: '22222222-2222-4222-8222-222222222222', email: 'two@example.cm', full_name: 'Two' },
                { id: '33333333-3333-4333-8333-333333333333', email: 'three@example.cm', full_name: 'Three' },
              ],
            }),
          }),
        };
      },
      auth: { admin: { getUserById: vi.fn() } },
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    sendViaResendMock
      .mockResolvedValueOnce({ ok: true, attempts: 1, messageId: 're_1' })
      .mockResolvedValueOnce({ ok: false, attempts: 1, error: 'resend_429: {"name":"daily_quota_exceeded"}' });

    const res = makeRes();
    await handler({
      method: 'POST',
      headers: {},
      body: {
        userIds: [
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222',
          '33333333-3333-4333-8333-333333333333',
        ],
        subject: 'Activez votre projet',
        message: 'Bonjour!',
        lang: 'fr',
      },
    }, res);

    expect(res.out.statusCode).toBe(200);
    // Must stop calling Resend after user #2 hits daily_quota_exceeded (user #3 is marked failed without calling Resend)
    expect(sendViaResendMock).toHaveBeenCalledTimes(2);
    expect(res.out.body).toMatchObject({
      ok: false,
      sent: 1,
      failed: 2,
      quotaExceeded: true,
      sentRecipients: [{ id: '11111111-1111-4111-8111-111111111111', email: 'one@example.cm', fullName: 'One' }],
      failedRecipients: [
        { id: '22222222-2222-4222-8222-222222222222', email: 'two@example.cm' },
        { id: '33333333-3333-4333-8333-333333333333', email: 'three@example.cm', error: 'resend_429: daily_quota_exceeded' },
      ],
    });
  });
});

describe('enrollBroadcastRecipientsIntoLifecycle (7-day reactivation handoff)', () => {
  it('enrolls eligible pre-launch users into their stage-matched 7-day sequence starting at Step 2 (+24h) and skips staff / connected / no_client users', async () => {
    const enrolledRows: any[] = [];
    const sends: any[] = [];

    const tables: Record<string, any[]> = {
      user_roles: [
        { user_id: 'u-contractor-new', role: 'contractor' },
        { user_id: 'u-contractor-onb', role: 'contractor' },
        { user_id: 'u-contractor-noclient', role: 'contractor' },
        { user_id: 'u-admin', role: 'admin' },
      ],
      contractor_onboarding: [
        { user_id: 'u-contractor-onb', client_intent: 'existing_project' },
        { user_id: 'u-contractor-noclient', client_intent: 'no_client' },
      ],
      projects: [
        { id: 'proj-1', user_id: 'u-homeowner-proj', name: 'Douala Villa', status: 'active' },
        { id: 'proj-2', user_id: 'u-homeowner-connected', name: 'Yaoundé Home', status: 'active' },
      ],
      project_viewers: [],
      contractor_invites: [
        { project_id: 'proj-2', contractor_user_id: 'someone-else', status: 'accepted', is_primary: true },
      ],
      lifecycle_sequences: [
        { key: 'cl_signup', enabled: true, trigger_event: 'user_signup', exit_events: ['project_created'], audience: 'client', recipient: 'self', match: { entry_source: 'independent_signup' }, followup_after_days: 7, skip_if_active_in: [] },
        { key: 'cl_project', enabled: true, trigger_event: 'project_created', exit_events: ['contractor_invited'], audience: 'client', recipient: 'self', match: {}, followup_after_days: 7, skip_if_active_in: [] },
        { key: 'cs_signup', enabled: true, trigger_event: 'user_signup', exit_events: ['contractor_onboarding_completed'], audience: 'contractor', recipient: 'self', match: { entry_source: 'independent_signup' }, followup_after_days: 7, skip_if_active_in: [] },
        { key: 'cs_onboarded', enabled: true, trigger_event: 'contractor_onboarding_completed', exit_events: ['project_created'], audience: 'contractor', recipient: 'self', match: { entry_source: 'independent_signup' }, followup_after_days: 7, skip_if_active_in: [] },
      ],
      lifecycle_sequence_steps: [
        { sequence_key: 'cl_signup', position: 1, delay_hours: 0, channel: 'email', code: 'CL01', subject_en: 'Welcome', body_en: 'Hi' },
        { sequence_key: 'cl_signup', position: 2, delay_hours: 24, channel: 'email', code: 'CL02', subject_en: 'Create project', body_en: 'Hi' },
        { sequence_key: 'cl_project', position: 1, delay_hours: 0, channel: 'email', code: 'CL05', subject_en: 'Project created', body_en: 'Hi' },
        { sequence_key: 'cl_project', position: 2, delay_hours: 24, channel: 'email', code: 'CL06', subject_en: 'Connect contractor', body_en: 'Hi' },
        { sequence_key: 'cs_signup', position: 1, delay_hours: 0, channel: 'email', code: 'CS01', subject_en: 'Welcome', body_en: 'Hi' },
        { sequence_key: 'cs_signup', position: 2, delay_hours: 24, channel: 'email', code: 'CS02', subject_en: 'Finish onboarding', body_en: 'Hi' },
        { sequence_key: 'cs_onboarded', position: 1, delay_hours: 0, channel: 'email', code: 'CS05', subject_en: 'Onboarded', body_en: 'Hi' },
        { sequence_key: 'cs_onboarded', position: 2, delay_hours: 24, channel: 'email', code: 'CS06', subject_en: 'Add project', body_en: 'Hi' },
      ],
      lifecycle_enrollments: enrolledRows,
      lifecycle_sends: sends,
      followup_queue: [],
    };

    const queryFor = (table: string) => {
      const filters: ((r: any) => boolean)[] = [];
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: unknown) => { filters.push(r => r[col] === val); return chain; },
        in: (col: string, vals: unknown[]) => { filters.push(r => vals.includes(r[col])); return chain; },
        is: (col: string, val: unknown) => { filters.push(r => (r[col] ?? null) === val); return chain; },
        order: () => chain,
        limit: () => chain,
        update: () => chain,
        insert: (row: any) => {
          sends.push(row);
          return Promise.resolve({ data: [row], error: null });
        },
        upsert: (row: any) => {
          const exists = enrolledRows.some(e => e.sequence_key === row.sequence_key && e.email === row.email && e.ref === row.ref);
          const inserted = exists ? [] : [{ id: `enr-${enrolledRows.length + 1}`, ...row }];
          if (!exists) enrolledRows.push(inserted[0]);
          return { select: () => Promise.resolve({ data: inserted, error: null }) };
        },
        then: (resolve: any, reject: any) => {
          const rows = (tables[table] ?? []).filter(r => filters.every(fn => fn(r)));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return chain;
    };

    const svc = {
      from: (table: string) => queryFor(table),
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    };

    const now = new Date('2026-12-01T12:00:00Z');
    const out = await enrollBroadcastRecipientsIntoLifecycle(
      svc,
      [
        { id: 'u-homeowner-new', email: 'ho-new@example.cm', fullName: 'Grace', lang: 'en' },
        { id: 'u-homeowner-proj', email: 'ho-proj@example.cm', fullName: 'Jean', lang: 'fr' },
        { id: 'u-homeowner-connected', email: 'ho-conn@example.cm', fullName: 'Marie', lang: 'fr' },
        { id: 'u-contractor-new', email: 'con-new@example.cm', fullName: 'Paul', lang: 'en' },
        { id: 'u-contractor-onb', email: 'con-onb@example.cm', fullName: 'Marc', lang: 'fr' },
        { id: 'u-contractor-noclient', email: 'con-no@example.cm', fullName: 'Eric', lang: 'en' },
        { id: 'u-admin', email: 'admin@tryjalla.com', fullName: 'Ruth', lang: 'en' },
      ],
      'Dec 1 Reactivation',
      now,
    );

    expect(out).toEqual({ enrolled: 4, skipped: 3 });
    expect(enrolledRows.map(r => [r.email, r.sequence_key, r.next_position, r.next_send_at])).toEqual([
      ['ho-new@example.cm', 'cl_signup', 2, '2026-12-02T12:00:00.000Z'],
      ['ho-proj@example.cm', 'cl_project', 2, '2026-12-02T12:00:00.000Z'],
      ['con-new@example.cm', 'cs_signup', 2, '2026-12-02T12:00:00.000Z'],
      ['con-onb@example.cm', 'cs_onboarded', 2, '2026-12-02T12:00:00.000Z'],
    ]);
    // Every enrollment records the broadcast subject as Step 1 so no duplicate Day-0 email fires.
    expect(sends.map(s => [s.email, s.subject])).toEqual([
      ['ho-new@example.cm', 'Dec 1 Reactivation'],
      ['ho-proj@example.cm', 'Dec 1 Reactivation'],
      ['con-new@example.cm', 'Dec 1 Reactivation'],
      ['con-onb@example.cm', 'Dec 1 Reactivation'],
    ]);
  });

  it('never enrolls a homeowner with a pending contractor invitation into cl_signup', async () => {
    const enrolledRows: any[] = [];
    const tables: Record<string, any[]> = {
      user_roles: [],
      contractor_onboarding: [],
      projects: [],
      project_viewers: [
        { user_id: null, project_id: 'p-contractor-build', email: 'invited-ho@example.cm', is_client: true, accepted_at: null, revoked_at: null },
      ],
      contractor_invites: [],
      lifecycle_sequences: [
        { key: 'cl_signup', enabled: true, trigger_event: 'user_signup', exit_events: ['project_created', 'invitation_accepted'], audience: 'client', recipient: 'self', match: { entry_source: 'independent_signup' }, followup_after_days: 7, skip_if_active_in: [] },
      ],
      lifecycle_sequence_steps: [
        { sequence_key: 'cl_signup', position: 1, delay_hours: 0, channel: 'email', code: 'CL01', subject_en: 'Welcome', body_en: 'Hi' },
        { sequence_key: 'cl_signup', position: 2, delay_hours: 24, channel: 'email', code: 'CL02', subject_en: 'Create project', body_en: 'Hi' },
      ],
    };

    const queryFor = (table: string) => {
      const filters: ((r: any) => boolean)[] = [];
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: unknown) => { filters.push(r => r[col] === val); return chain; },
        in: (col: string, vals: unknown[]) => { filters.push(r => vals.includes(r[col])); return chain; },
        is: (col: string, val: unknown) => { filters.push(r => (r[col] ?? null) === val); return chain; },
        order: () => chain,
        limit: () => chain,
        update: () => chain,
        insert: () => Promise.resolve({ data: [], error: null }),
        upsert: (row: any) => {
          enrolledRows.push(row);
          return { select: () => Promise.resolve({ data: [{ id: 'enr-1', ...row }], error: null }) };
        },
        then: (resolve: any, reject: any) => {
          const rows = (tables[table] ?? []).filter(r => filters.every(fn => fn(r)));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return chain;
    };

    const out = await enrollBroadcastRecipientsIntoLifecycle(
      { from: (table: string) => queryFor(table), rpc: vi.fn().mockResolvedValue({ data: null, error: null }) },
      [{ id: 'u-invited-pending', email: 'invited-ho@example.cm', fullName: 'Favour', lang: 'en' }],
      'Dec 10 Reactivation',
      new Date('2026-12-10T12:00:00Z'),
    );

    expect(out).toEqual({ enrolled: 0, skipped: 1 });
    expect(enrolledRows).toHaveLength(0);
  });

  it('validates flyer image URLs and embeds HTTPS flyers cleanly into broadcast HTML', () => {
    expect(resolveBroadcastImageUrl('https://qgpqkphigifolkceymhw.supabase.co/storage/v1/object/public/broadcast-media/flyer.jpg'))
      .toBe('https://qgpqkphigifolkceymhw.supabase.co/storage/v1/object/public/broadcast-media/flyer.jpg');
    expect(resolveBroadcastImageUrl('http://insecure.example.com/flyer.jpg')).toBeNull();
    expect(resolveBroadcastImageUrl('javascript:alert(1)')).toBeNull();

    const html = adminBroadcastHtml({
      lang: 'en',
      body: 'Hi {{name}}, see the flyer below.',
      recipientName: 'Ruth Ijoma',
      actionLabel: 'Register now',
      actionPath: 'https://forms.gle/AeVFjRDQQPrFaas37',
      imageUrl: 'https://qgpqkphigifolkceymhw.supabase.co/storage/v1/object/public/broadcast-media/webinar.jpg',
    });
    expect(html).toContain('<img src="https://qgpqkphigifolkceymhw.supabase.co/storage/v1/object/public/broadcast-media/webinar.jpg"');
    expect(html).toContain('href="https://forms.gle/AeVFjRDQQPrFaas37"');
  });
});
