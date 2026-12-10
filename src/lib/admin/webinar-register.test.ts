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
  webinarConfirmationSubject,
} from '@/lib/email/webinar-confirmation-html';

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

describe('bilingual webinar confirmation email', () => {
  it('renders localized English and French subject, HTML, and plain text', () => {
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
  });
});

describe('webinar-register API handler', () => {
  it('rejects missing language, short name, or invalid email', async () => {
    const res1 = fakeRes();
    await handler({ method: 'POST', body: { fullName: 'Jean', email: 'jean@cm.co' } }, res1);
    expect(res1.statusCode).toBe(400);
    expect(res1.body.error).toBe('invalid_language');

    const res2 = fakeRes();
    await handler({ method: 'POST', body: { preferredLang: 'fr', fullName: 'J', email: 'jean@cm.co' } }, res2);
    expect(res2.statusCode).toBe(400);
    expect(res2.body.error).toBe('name_required');

    const res3 = fakeRes();
    await handler({ method: 'POST', body: { preferredLang: 'en', fullName: 'Jean Paul', email: 'not-an-email' } }, res3);
    expect(res3.statusCode).toBe(400);
    expect(res3.body.error).toBe('invalid_email');
  });

  it('registers a French contractor, sends a French confirmation email, and stays idempotent on repeat submit', async () => {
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
        companyName: 'Kamga BTP',
        utmSource: 'whatsapp',
      },
    }, res1);

    expect(res1.statusCode).toBe(200);
    expect(res1.body).toMatchObject({ ok: true, alreadyRegistered: false, emailSent: true, lang: 'fr' });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({
      preferred_lang: 'fr',
      email: 'jp.kamga@example.cm',
      city: 'Douala',
      utm_source: 'whatsapp',
      confirmation_email_id: 'resend_webinar_1',
    });
    expect(h.sendViaResend).toHaveBeenCalledOnce();
    expect(h.sendViaResend.mock.calls[0][0]).toMatchObject({
      to: 'jp.kamga@example.cm',
      idempotencyKey: 'webinar/contractors-2026-12-22/jp.kamga@example.cm',
    });

    // Re-submitting updates language/details without duplicating the row or resending confirmation email.
    const res2 = fakeRes();
    await handler({
      method: 'POST',
      body: {
        preferredLang: 'en',
        fullName: 'Jean-Paul Kamga',
        email: 'jp.kamga@example.cm',
        city: 'Yaoundé',
      },
    }, res2);

    expect(res2.statusCode).toBe(200);
    expect(res2.body).toMatchObject({ ok: true, alreadyRegistered: true, emailSent: true, lang: 'en' });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ preferred_lang: 'en', city: 'Yaoundé' });
    expect(h.sendViaResend).toHaveBeenCalledOnce();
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
        email: 'bot@spam.test',
        website: 'https://spam.example',
      },
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, emailSent: false });
    expect(db.rows).toHaveLength(0);
    expect(h.sendViaResend).not.toHaveBeenCalled();
  });
});
