import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  communicationSettings: vi.fn(),
  sendViaResend: vi.fn(),
}));

vi.mock('../../../api/_lib/communication-email.js', () => ({
  communicationSettings: h.communicationSettings,
}));
vi.mock('../../../api/_lib/resend-send.js', () => ({
  sendViaResend: h.sendViaResend,
}));

import {
  activeWebinarReminderSlot,
  buildWebinarReminderEmail,
  WEBINAR_REMINDER_SLOTS,
} from '@/lib/email/webinar-reminder-html';
import { runWebinarReminders } from '../../../api/_lib/webinar-reminders';

function fakeDb(state: {
  registrations: any[];
  roles: any[];
  profiles: any[];
  optOuts?: any[];
  deliveries?: any[];
}) {
  const deliveries = [...(state.deliveries ?? [])];
  const from = (table: string) => {
    const filters: ((r: any) => boolean)[] = [];
    let insertRow: any = null;
    const q: any = {
      select: () => q,
      eq: (col: string, val: unknown) => { filters.push(r => r[col] === val); return q; },
      in: (col: string, vals: unknown[]) => { filters.push(r => vals.includes(r[col])); return q; },
      insert: (row: any) => { insertRow = row; return q; },
      then: (resolve: any, reject: any) => {
        if (insertRow && table === 'webinar_reminder_deliveries') {
          deliveries.push(insertRow);
          return Promise.resolve({ data: [insertRow], error: null }).then(resolve, reject);
        }
        const source =
          table === 'webinar_reminder_deliveries' ? deliveries
          : table === 'webinar_registrations' ? state.registrations
          : table === 'user_roles' ? state.roles
          : table === 'profiles' ? state.profiles
          : table === 'communication_preferences' ? (state.optOuts ?? [])
          : [];
        return Promise.resolve({ data: source.filter(r => filters.every(fn => fn(r))), error: null }).then(resolve, reject);
      },
    };
    return q;
  };
  return { from, rpc: vi.fn(), deliveries };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.communicationSettings.mockResolvedValue({
    delivery_enabled: true,
    sender_name: 'Groundwork by Jalla',
    sender_email: 'noreply@mail.tryjalla.com',
    followup_sender_email: 'hello@mail.tryjalla.com',
    test_recipients: [],
  });
  h.sendViaResend.mockResolvedValue({ ok: true, messageId: 'resend_rem_1' });
});

describe('Dec 14-21 webinar reminder schedule & templates', () => {
  it('activates only on Dec 14, 16, 18 and 3-day countdown Dec 19, 20, 21 after 09:00 WAT', () => {
    expect(WEBINAR_REMINDER_SLOTS.map(s => s.day)).toEqual([
      '2026-12-14', '2026-12-16', '2026-12-18',
      '2026-12-19', '2026-12-20', '2026-12-21',
    ]);

    // Off-days & pre-9am WAT stay silent
    expect(activeWebinarReminderSlot(new Date('2026-12-13T12:00:00Z'))).toBeNull();
    expect(activeWebinarReminderSlot(new Date('2026-12-14T07:30:00Z'))).toBeNull(); // 08:30 WAT
    expect(activeWebinarReminderSlot(new Date('2026-12-15T12:00:00Z'))).toBeNull();
    expect(activeWebinarReminderSlot(new Date('2026-12-17T12:00:00Z'))).toBeNull();
    expect(activeWebinarReminderSlot(new Date('2026-12-22T19:05:00Z'))).toBeNull();

    // Active reminder & countdown windows
    expect(activeWebinarReminderSlot(new Date('2026-12-14T08:05:00Z'))?.kind).toBe('reminder');
    expect(activeWebinarReminderSlot(new Date('2026-12-19T10:00:00Z'))).toMatchObject({ kind: 'countdown', daysLeft: 3 });
    expect(activeWebinarReminderSlot(new Date('2026-12-21T10:00:00Z'))).toMatchObject({ kind: 'countdown', daysLeft: 1 });
  });

  it('sends separate bilingual versions to registered vs unregistered contractors without duplicates', async () => {
    const db = fakeDb({
      registrations: [
        { webinar_slug: 'contractors-2026-12-22', email: 'registered@cm.co', full_name: 'Paul Kamga', preferred_lang: 'fr' },
      ],
      roles: [
        { user_id: 'u1', role: 'contractor' },
        { user_id: 'u2', role: 'contractor' },
        { user_id: 'u3', role: 'contractor' },
      ],
      profiles: [
        { id: 'u1', email: 'registered@cm.co', full_name: 'Paul Kamga', preferred_lang: 'fr' },
        { id: 'u2', email: 'unregistered@cm.co', full_name: 'Eric Mbah', preferred_lang: 'en' },
        { id: 'u3', email: 'dummy@mailinator.com', full_name: 'Test Bot', preferred_lang: 'en' },
      ],
    });

    const day1 = new Date('2026-12-19T09:00:00Z'); // 3-day countdown
    const res1 = await runWebinarReminders(db, day1, 20);
    expect(res1).toEqual({
      activeDay: '2026-12-19',
      registeredSent: 1,
      unregisteredSent: 1,
      skipped: 0,
      failed: 0,
    });
    expect(h.sendViaResend).toHaveBeenCalledTimes(2);
    expect(h.sendViaResend.mock.calls[0][0].to).toBe('registered@cm.co');
    expect(h.sendViaResend.mock.calls[0][0].subject).toContain('J-3');
    expect(h.sendViaResend.mock.calls[1][0].to).toBe('unregistered@cm.co');
    expect(h.sendViaResend.mock.calls[1][0].subject).toContain('3 days left');
    expect(h.sendViaResend.mock.calls[1][0].html).toContain('https://docs.google.com/forms/d/1sE4vuC1t9aQKNxsFxoGvK-R9usegVO4nckPW959aP3c/viewform');

    // Second 5-min cron tick on same day sends 0 duplicates
    const res2 = await runWebinarReminders(db, day1, 20);
    expect(res2.registeredSent).toBe(0);
    expect(res2.unregisteredSent).toBe(0);
    expect(h.sendViaResend).toHaveBeenCalledTimes(2);

    // Template renders Google Meet link cleanly when configured
    const tomorrowReg = buildWebinarReminderEmail({
      slot: WEBINAR_REMINDER_SLOTS[5],
      audience: 'registered',
      lang: 'en',
      fullName: 'Eric Mbah',
      meetUrl: 'https://meet.google.com/xyz-abcd-efg',
    });
    expect(tomorrowReg.subject).toContain('Tomorrow!');
    expect(tomorrowReg.html).toContain('https://meet.google.com/xyz-abcd-efg');
  });
});
