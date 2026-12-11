import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  getSupabaseAdmin: vi.fn(),
  sendViaResend: vi.fn(),
}));

vi.mock('../../../api/_lib/stripe.js', () => ({ getSupabaseAdmin: h.getSupabaseAdmin }));
vi.mock('../../../api/_lib/resend-send.js', () => ({ sendViaResend: h.sendViaResend }));

import { handler } from '../../../api/_handlers/webinar-register';
import {
  buildWebinarConfirmationHtml,
  buildWebinarConfirmationText,
  buildWebinarTeamAlertHtml,
  webinarConfirmationSubject,
  webinarTeamAlertSubject,
} from '@/lib/email/webinar-confirmation-html';
import {
  WEBINAR_END_MS,
  WEBINAR_TARGET_MS,
  getCountdownParts,
} from '@/components/webinar/WebinarCountdown';

function fakeRes() {
  let code = 200;
  let body: any = null;
  const res: any = {
    status: (s: number) => { code = s; return res; },
    json: (payload: any) => { body = payload; return res; },
    get statusCode() { return code; },
    get body() { return body; },
  };
  return res;
}

function fakeWebinarDb(initial: any[] = []) {
  const rows = [...initial];
  const from = (table: string) => {
    const filters: ((r: any) => boolean)[] = [];
    let op: 'select' | 'insert' | 'update' = 'select';
    let payload: any;
    const q: any = {
      select: () => q,
      eq: (col: string, val: unknown) => { filters.push(r => r[col] === val); return q; },
      ilike: (col: string, val: string) => { filters.push(r => String(r[col] ?? '').toLowerCase() === val.toLowerCase()); return q; },
      insert: (row: any) => { op = 'insert'; payload = row; return q; },
      update: (patch: any) => { op = 'update'; payload = patch; return q; },
      maybeSingle: async () => {
        if (table !== 'webinar_registrations') return { data: null, error: null };
        const hit = rows.find(r => filters.every(fn => fn(r))) ?? null;
        return { data: hit, error: null };
      },
      single: async () => {
        if (op === 'insert') {
          const inserted = { id: `reg-${rows.length + 1}`, ...payload };
          rows.push(inserted);
          return { data: inserted, error: null };
        }
        const hit = rows.find(r => filters.every(fn => fn(r))) ?? null;
        return { data: hit, error: null };
      },
      then: (resolve: any, reject: any) => {
        if (op === 'update') {
          for (const r of rows) {
            if (filters.every(fn => fn(r))) Object.assign(r, payload);
          }
        }
        return Promise.resolve({ data: rows.filter(r => filters.every(fn => fn(r))), error: null }).then(resolve, reject);
      },
    };
    return q;
  };
  return { from, rows };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('PUBLIC_SITE_URL', 'https://www.tryjalla.com');
  h.sendViaResend.mockResolvedValue({ ok: true, messageId: 'resend_webinar_1' });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('bilingual webinar confirmation & team alert emails', () => {
  it('renders localized English and French confirmation copy and team alert with running totals', () => {
    expect(webinarConfirmationSubject('en')).toContain('Dec 22, 2026');
    expect(webinarConfirmationSubject('fr')).toContain('22 déc. 2026');

    const htmlEn = buildWebinarConfirmationHtml({ fullName: 'Paul Kamga', lang: 'en' });
    expect(htmlEn).toContain('Hi Paul,');
    expect(htmlEn).toContain('English');
    expect(htmlEn).toContain('Tuesday, December 22, 2026');

    const htmlFr = buildWebinarConfirmationHtml({
      fullName: 'Marie Nguemo',
      lang: 'fr',
      meetUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(htmlFr).toContain('Bonjour Marie,');
    expect(htmlFr).toContain('Français');
    expect(htmlFr).toContain('https://meet.google.com/abc-defg-hij');

    const textFr = buildWebinarConfirmationText({ fullName: 'Marie Nguemo', lang: 'fr' });
    expect(textFr).toContain('Langue enregistrée : Français');

    expect(webinarTeamAlertSubject({ fullName: 'Marie Nguemo', lang: 'fr', role: 'Builder' }))
      .toContain('FR');
    const alertHtml = buildWebinarTeamAlertHtml({
      fullName: 'Marie Nguemo',
      email: 'marie@btp.cm',
      whatsappPhone: '+237 670 000 002',
      city: 'Douala',
      role: 'Builder',
      lang: 'fr',
      totalCount: 12,
      enCount: 7,
      frCount: 5,
    });
    expect(alertHtml).toContain('Running total: 12 registered (7 EN · 5 FR)');
    expect(alertHtml).toContain('https://www.tryjalla.com/admin/webinar');
  });
});

describe('webinar-register API handler', () => {
  it('validates language and all 5 required registration fields', async () => {
    const baseValid = {
      preferredLang: 'en',
      fullName: 'Jean Paul',
      whatsappPhone: '+237 670 000 001',
      email: 'jean@cm.co',
      city: 'Douala',
      specialty: 'Contractor',
    };

    const cases: [Record<string, unknown>, string][] = [
      [{ ...baseValid, preferredLang: '' }, 'invalid_language'],
      [{ ...baseValid, fullName: 'J' }, 'name_required'],
      [{ ...baseValid, whatsappPhone: '123' }, 'phone_required'],
      [{ ...baseValid, email: 'not-an-email' }, 'invalid_email'],
      [{ ...baseValid, city: '' }, 'city_required'],
      [{ ...baseValid, specialty: '' }, 'role_required'],
    ];

    for (const [body, expectedError] of cases) {
      const res = fakeRes();
      await handler({ method: 'POST', body }, res);
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toBe(expectedError);
    }
  });

  it('registers a French contractor, sends registrant confirmation + team alert, and stays idempotent on repeat submit', async () => {
    const db = fakeWebinarDb();
    h.getSupabaseAdmin.mockReturnValue(db);

    const res1 = fakeRes();
    await handler({
      method: 'POST',
      body: {
        preferredLang: 'fr',
        fullName: 'Jean-Paul Kamga',
        email: 'JP.Kamga@Example.CM',
        whatsappPhone: '+237 670 000 001',
        city: 'Douala',
        specialty: 'Contractor',
        utmSource: 'whatsapp',
      },
    }, res1);

    expect(res1.statusCode).toBe(200);
    expect(res1.body).toMatchObject({
      ok: true,
      alreadyRegistered: false,
      emailSent: true,
      teamNotified: true,
      lang: 'fr',
    });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({
      preferred_lang: 'fr',
      email: 'jp.kamga@example.cm',
      city: 'Douala',
      specialty: 'Contractor',
      utm_source: 'whatsapp',
      confirmation_email_id: 'resend_webinar_1',
    });
    // 1st send: French confirmation to registrant; 2nd & 3rd sends: alerts to partner@ & contact@
    expect(h.sendViaResend).toHaveBeenCalledTimes(3);
    expect(h.sendViaResend.mock.calls[0][0]).toMatchObject({
      to: 'jp.kamga@example.cm',
      idempotencyKey: 'webinar/contractors-2026-12-22/jp.kamga@example.cm',
    });
    expect(h.sendViaResend.mock.calls.slice(1).map(c => c[0].to)).toEqual([
      'partner@tryjalla.com',
      'contact@tryjalla.com',
    ]);
    expect(h.sendViaResend.mock.calls[1][0].replyTo).toBe('jp.kamga@example.cm');

    // Re-submitting updates language/details without duplicating rows or resending emails.
    const res2 = fakeRes();
    await handler({
      method: 'POST',
      body: {
        preferredLang: 'en',
        fullName: 'Jean-Paul Kamga',
        whatsappPhone: '+237 670 000 001',
        email: 'jp.kamga@example.cm',
        city: 'Yaoundé',
        specialty: 'Project Manager',
      },
    }, res2);

    expect(res2.statusCode).toBe(200);
    expect(res2.body).toMatchObject({
      ok: true,
      alreadyRegistered: true,
      emailSent: true,
      teamNotified: false,
      lang: 'en',
    });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ preferred_lang: 'en', city: 'Yaoundé', specialty: 'Project Manager' });
    expect(h.sendViaResend).toHaveBeenCalledTimes(3);
  });

  it('silently ignores honeypot bot submissions without saving or emailing', async () => {
    const db = fakeWebinarDb();
    h.getSupabaseAdmin.mockReturnValue(db);

    const res = fakeRes();
    await handler({
      method: 'POST',
      body: {
        preferredLang: 'en',
        fullName: 'Spam Bot',
        whatsappPhone: '+237 670 000 000',
        email: 'bot@spam.test',
        city: 'Douala',
        specialty: 'Contractor',
        website: 'https://spam.example',
      },
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, emailSent: false });
    expect(db.rows).toHaveLength(0);
    expect(h.sendViaResend).not.toHaveBeenCalled();
  });
});

describe('getCountdownParts', () => {
  it('computes upcoming days/hours/minutes/seconds, live window, and ended cutoff', () => {
    const before = WEBINAR_TARGET_MS - (2 * 86_400 + 3 * 3_600 + 15 * 60 + 42) * 1000;
    expect(getCountdownParts(before)).toEqual({
      days: 2,
      hours: 3,
      minutes: 15,
      seconds: 42,
      status: 'upcoming',
    });

    expect(getCountdownParts(WEBINAR_TARGET_MS + 30 * 60 * 1000)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      status: 'live',
    });

    expect(getCountdownParts(WEBINAR_END_MS + 1000)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      status: 'ended',
    });
  });
});
