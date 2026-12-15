import { communicationSettings } from './communication-email.js';
import { sendViaResend } from './resend-send.js';
import { DEFAULT_WEBINAR_MEET_URL, DEFAULT_WEBINAR_SLUG } from '../../src/lib/email/webinar-confirmation-html.js';
import {
  DEFAULT_WEBINAR_REGISTER_URL,
  activeWebinarReminderSlot,
  buildWebinarReminderEmail,
  type WebinarReminderAudience,
} from '../../src/lib/email/webinar-reminder-html.js';

type Svc = { from: (t: string) => any; rpc: (name: string, args?: Record<string, unknown>) => any };

const TEST_EMAIL_RE = /@mailinator\.com$|@example\.(com|org|net)$|@yopmail\.com$/i;

export interface WebinarReminderRunResult {
  activeDay: string | null;
  registeredSent: number;
  unregisteredSent: number;
  skipped: number;
  failed: number;
}

/**
 * Automated Dec 14, 16, 18 reminders + Dec 19, 20, 21 3-day countdown runner.
 * Called automatically from `/api/lifecycle-run` (every 5 minutes via Vercel Cron).
 *
 * - Registered contractors (`webinar_registrations`) receive the `registered` version
 *   in their chosen webinar language (`en` | `fr`).
 * - Contractors on Groundwork who have NOT yet registered receive the `unregistered`
 *   invitation version in their profile language — and automatically leave that track
 *   the instant they register on `/webinar`.
 * - Every send is recorded in `webinar_reminder_deliveries` and protected by a Resend
 *   idempotency key so nobody ever receives a duplicate email for the same campaign day.
 */
export async function runWebinarReminders(
  svc: Svc,
  now = new Date(),
  maxPerRun = 20,
): Promise<WebinarReminderRunResult> {
  const tally: WebinarReminderRunResult = {
    activeDay: null,
    registeredSent: 0,
    unregisteredSent: 0,
    skipped: 0,
    failed: 0,
  };

  const slot = activeWebinarReminderSlot(now);
  if (!slot) return tally;
  tally.activeDay = slot.day;

  const settings = await communicationSettings(svc);
  if (!settings.delivery_enabled) return tally;

  const slug = DEFAULT_WEBINAR_SLUG;
  const senderEmail = settings.followup_sender_email || settings.sender_email || 'noreply@mail.tryjalla.com';
  const senderName = settings.sender_name || 'Groundwork by Jalla';
  const from = `${senderName} <${senderEmail}>`;
  const meetUrl = process.env.WEBINAR_MEET_URL?.trim() || DEFAULT_WEBINAR_MEET_URL;
  const registerUrl = process.env.WEBINAR_REGISTER_URL?.trim() || DEFAULT_WEBINAR_REGISTER_URL;
  const topicEn = process.env.WEBINAR_TOPIC_EN || null;
  const topicFr = process.env.WEBINAR_TOPIC_FR || null;
  const testSet = new Set(
    (settings.test_recipients ?? [])
      .map((e: string) => e.trim().toLowerCase())
      .filter(Boolean),
  );

  // 1. Already-sent deliveries for this campaign day
  const { data: sentRows, error: sentErr } = await svc
    .from('webinar_reminder_deliveries')
    .select('audience, email')
    .eq('webinar_slug', slug)
    .eq('campaign_day', slot.day);
  if (sentErr) {
    // Migration not applied yet — skip quietly without breaking lifecycle-run
    if (['PGRST205', '42P01'].includes(String(sentErr.code ?? ''))) return tally;
    throw sentErr;
  }

  const alreadySent = new Set<string>(
    ((sentRows ?? []) as { audience: string; email: string }[]).map(
      r => `${r.audience}:${r.email.trim().toLowerCase()}`,
    ),
  );

  // 2. Opted-out emails from communication_preferences
  const { data: optOutRows } = await svc
    .from('communication_preferences')
    .select('email')
    .eq('reminders_opted_out', true);
  const optedOut = new Set<string>(
    ((optOutRows ?? []) as { email?: string }[])
      .map(r => (r.email ?? '').trim().toLowerCase())
      .filter(Boolean),
  );

  // 3. Registered audience (`webinar_registrations`)
  const { data: regRows, error: regErr } = await svc
    .from('webinar_registrations')
    .select('email, full_name, preferred_lang')
    .eq('webinar_slug', slug);
  if (regErr) {
    if (['PGRST205', '42P01'].includes(String(regErr.code ?? ''))) return tally;
    throw regErr;
  }

  const registeredEmails = new Set<string>();
  const queue: { audience: WebinarReminderAudience; email: string; fullName: string | null; lang: 'en' | 'fr' }[] = [];

  for (const r of (regRows ?? []) as { email?: string; full_name?: string; preferred_lang?: string }[]) {
    const email = (r.email ?? '').trim().toLowerCase();
    if (!email) continue;
    registeredEmails.add(email);
    if (optedOut.has(email)) continue;
    if (testSet.size > 0 && !testSet.has(email)) continue;
    if (alreadySent.has(`registered:${email}`)) continue;
    queue.push({
      audience: 'registered',
      email,
      fullName: r.full_name ?? null,
      lang: r.preferred_lang === 'fr' ? 'fr' : 'en',
    });
  }

  // 4. Unregistered contractors (`user_roles` role='contractor' joined via `profiles`)
  const { data: contractorRoles } = await svc
    .from('user_roles')
    .select('user_id')
    .eq('role', 'contractor');
  const contractorIds = [...new Set(((contractorRoles ?? []) as { user_id?: string }[]).map(r => r.user_id).filter(Boolean))] as string[];

  if (contractorIds.length > 0) {
    const { data: profiles } = await svc
      .from('profiles')
      .select('id, email, full_name, preferred_lang')
      .in('id', contractorIds);

    const seenUnreg = new Set<string>();
    for (const p of (profiles ?? []) as { email?: string; full_name?: string; preferred_lang?: string }[]) {
      const email = (p.email ?? '').trim().toLowerCase();
      if (!email || !email.includes('@')) continue;
      if (seenUnreg.has(email) || registeredEmails.has(email)) continue;
      seenUnreg.add(email);
      if (optedOut.has(email)) continue;
      if (testSet.size === 0 && TEST_EMAIL_RE.test(email)) continue;
      if (testSet.size > 0 && !testSet.has(email)) continue;
      if (alreadySent.has(`unregistered:${email}`)) continue;
      queue.push({
        audience: 'unregistered',
        email,
        fullName: p.full_name ?? null,
        lang: p.preferred_lang === 'fr' ? 'fr' : 'en',
      });
    }
  }

  // 5. Send batch up to `maxPerRun` (5-min cron smoothly drains remaining queue)
  for (const item of queue.slice(0, maxPerRun)) {
    const emailDoc = buildWebinarReminderEmail({
      slot,
      audience: item.audience,
      lang: item.lang,
      fullName: item.fullName,
      meetUrl,
      registerUrl,
      topicEn,
      topicFr,
    });

    const sent = await sendViaResend({
      to: item.email,
      from,
      replyTo: 'partner@tryjalla.com',
      subject: emailDoc.subject,
      html: emailDoc.html,
      text: emailDoc.text,
      idempotencyKey: `webinar-reminder/${slug}/${slot.day}/${item.audience}/${item.email}`,
    });

    if (!sent.ok) {
      tally.failed += 1;
      continue;
    }

    const { error: logErr } = await svc.from('webinar_reminder_deliveries').insert({
      webinar_slug: slug,
      campaign_day: slot.day,
      audience: item.audience,
      email: item.email,
      lang: item.lang,
      provider_message_id: sent.messageId ?? null,
    });

    if (logErr) {
      tally.skipped += 1;
      continue;
    }

    if (item.audience === 'registered') tally.registeredSent += 1;
    else tally.unregisteredSent += 1;
  }

  return tally;
}
