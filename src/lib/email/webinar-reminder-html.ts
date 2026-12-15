import { emailShell, esc, primaryButton } from './shell.js';
import { siteUrl } from '../site-url.js';

export type WebinarReminderAudience = 'registered' | 'unregistered';

export interface WebinarCampaignSlot {
  /** YYYY-MM-DD in WAT (UTC+1) */
  day: string;
  /** Days remaining until Tuesday, Dec 22, 2026 */
  daysLeft: number;
  kind: 'reminder' | 'countdown';
  /** Start timestamp (09:00 WAT = 08:00 UTC) when this day's reminders unlock */
  unlockAtIso: string;
}

/**
 * Exact schedule requested by Ruth for the Dec 22, 2026 Contractor Webinar:
 * - Reminders: Dec 14, Dec 16, Dec 18
 * - 3-Day Countdown: Dec 19, Dec 20, Dec 21
 */
export const WEBINAR_REMINDER_SLOTS: readonly WebinarCampaignSlot[] = [
  { day: '2026-12-14', daysLeft: 8, kind: 'reminder', unlockAtIso: '2026-12-14T08:00:00Z' },
  { day: '2026-12-16', daysLeft: 6, kind: 'reminder', unlockAtIso: '2026-12-16T08:00:00Z' },
  { day: '2026-12-18', daysLeft: 4, kind: 'reminder', unlockAtIso: '2026-12-18T08:00:00Z' },
  { day: '2026-12-19', daysLeft: 3, kind: 'countdown', unlockAtIso: '2026-12-19T08:00:00Z' },
  { day: '2026-12-20', daysLeft: 2, kind: 'countdown', unlockAtIso: '2026-12-20T08:00:00Z' },
  { day: '2026-12-21', daysLeft: 1, kind: 'countdown', unlockAtIso: '2026-12-21T08:00:00Z' },
];

// Event kickoff: Tuesday, Dec 22, 2026 · 8:00 PM WAT (19:00 UTC)
export const WEBINAR_KICKOFF_MS = Date.parse('2026-12-22T19:00:00Z');

/**
 * Returns the active campaign slot for `now` (in WAT / UTC+1), or null on off-days
 * (e.g. before Dec 14, on Dec 15 or Dec 17, or once the Dec 22 webinar starts).
 */
export function activeWebinarReminderSlot(now: Date): WebinarCampaignSlot | null {
  const nowMs = now.getTime();
  if (nowMs >= WEBINAR_KICKOFF_MS) return null;

  // Format current WAT (UTC+1) calendar date as YYYY-MM-DD
  const wat = new Date(nowMs + 60 * 60 * 1000);
  const y = wat.getUTCFullYear();
  const m = String(wat.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wat.getUTCDate()).padStart(2, '0');
  const todayWat = `${y}-${m}-${d}`;

  const slot = WEBINAR_REMINDER_SLOTS.find(s => s.day === todayWat) ?? null;
  if (!slot) return null;
  if (nowMs < Date.parse(slot.unlockAtIso)) return null;
  return slot;
}

export const DEFAULT_WEBINAR_REGISTER_URL =
  'https://docs.google.com/forms/d/1sE4vuC1t9aQKNxsFxoGvK-R9usegVO4nckPW959aP3c/viewform';

export interface WebinarReminderEmailInput {
  slot: WebinarCampaignSlot;
  audience: WebinarReminderAudience;
  lang: 'en' | 'fr';
  fullName?: string | null;
  meetUrl?: string | null;
  registerUrl?: string | null;
  topicEn?: string | null;
  topicFr?: string | null;
  site?: string;
}

function firstNameOf(fullName?: string | null): string {
  const clean = (fullName ?? '').trim();
  if (!clean) return '';
  return clean.split(/\s+/)[0] ?? '';
}

export function webinarReminderSubject(input: Pick<WebinarReminderEmailInput, 'slot' | 'audience' | 'lang'>): string {
  const isFr = input.lang === 'fr';
  const { daysLeft, kind } = input.slot;

  if (input.audience === 'registered') {
    if (daysLeft === 1) {
      return isFr
        ? 'C’est demain ! Session en direct Groundwork — Mar. 22 déc. à 20h00 WAT'
        : 'Tomorrow! Groundwork Contractor Live Session — Tue, Dec 22 at 8:00 PM WAT';
    }
    if (kind === 'countdown') {
      return isFr
        ? `J-${daysLeft} : Rappel pour votre session en direct Groundwork (22 déc.)`
        : `${daysLeft} days to go: Groundwork Contractor Live Session (Dec 22)`;
    }
    return isFr
      ? `Rappel : Votre place est réservée pour le 22 décembre (${daysLeft} jours)`
      : `Reminder: Your seat is confirmed for Dec 22 (${daysLeft} days away)`;
  }

  // Unregistered audience
  if (daysLeft === 1) {
    return isFr
      ? 'Dernier appel — Le webinaire Entrepreneurs a lieu demain (20h00 WAT)'
      : 'Final call — Free Contractor Live Webinar is tomorrow (8:00 PM WAT)';
  }
  if (kind === 'countdown') {
    return isFr
      ? `Plus que ${daysLeft} jours : Réservez votre place gratuite pour le 22 déc.`
      : `${daysLeft} days left: Reserve your free seat for the Dec 22 Contractor Webinar`;
  }
  return isFr
    ? 'Invitation : Session en direct Groundwork pour Entrepreneurs — Mar. 22 déc.'
    : 'You’re invited: Groundwork Contractor Live Webinar — Tue, Dec 22 (Free)';
}

export function buildWebinarReminderEmail(input: WebinarReminderEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const isFr = input.lang === 'fr';
  const first = firstNameOf(input.fullName);
  const base = (input.site || siteUrl()).replace(/\/+$/, '');
  const meetUrl = input.meetUrl && /^https:\/\//i.test(input.meetUrl.trim()) ? input.meetUrl.trim() : null;
  const customRegisterUrl =
    input.registerUrl && /^https:\/\//i.test(input.registerUrl.trim()) ? input.registerUrl.trim() : null;
  const registerUrl = customRegisterUrl || DEFAULT_WEBINAR_REGISTER_URL;
  const topic = isFr
    ? (input.topicFr?.trim() || 'Le marché de la diaspora : comment se faire remarquer, choisir et inspirer confiance.')
    : (input.topicEn?.trim() || 'The Diaspora Market: How to Get Noticed, Chosen and Trusted.');
  const dateLabel = isFr
    ? 'Mardi 22 décembre 2026 · 20h00 – 21h00 WAT (Google Meet)'
    : 'Tuesday, December 22, 2026 · 8:00 PM – 9:00 PM WAT (Google Meet)';

  const subject = webinarReminderSubject(input);
  const greeting = isFr
    ? `Bonjour${first ? ` ${esc(first)}` : ''},`
    : `Hi${first ? ` ${esc(first)}` : ''},`;

  const badgeText =
    input.slot.daysLeft === 1
      ? (isFr ? 'C’EST DEMAIN · 22 DÉCEMBRE' : 'TOMORROW · DEC 22')
      : input.slot.kind === 'countdown'
        ? (isFr ? `COMPTE À REBOURS · J-${input.slot.daysLeft}` : `COUNTDOWN · ${input.slot.daysLeft} DAYS TO GO`)
        : (isFr ? 'WEBINAIRE ENTREPRENEURS · GRATUIT' : 'CONTRACTOR LIVE WEBINAR · FREE');

  const lead =
    input.audience === 'registered'
      ? (isFr
        ? `Petit rappel : votre place est bien confirmée pour notre session en direct <strong>« ${esc(topic)} »</strong> dans <strong>${input.slot.daysLeft} ${input.slot.daysLeft === 1 ? 'jour' : 'jours'}</strong>.`
        : `Quick reminder: your seat is confirmed for our live session <strong>“${esc(topic)}”</strong> — just <strong>${input.slot.daysLeft} ${input.slot.daysLeft === 1 ? 'day' : 'days'}</strong> away.`)
      : (isFr
        ? `Vous n’avez pas encore réservé votre place ? Rejoignez des entrepreneurs et chefs de chantier le <strong>mardi 22 décembre</strong> pour notre session gratuite : <strong>« ${esc(topic)} »</strong>.`
        : `Haven’t saved your seat yet? Join fellow contractors, builders, and project managers on <strong>Tuesday, Dec 22</strong> for our free live session: <strong>“${esc(topic)}”</strong>.`);

  const body =
    input.audience === 'registered'
      ? (isFr
        ? 'Nous échangerons sur les défis concrets des chantiers, la confiance des clients de la diaspora et comment structurer vos projets plus efficacement avec Groundwork by Jalla. N’hésitez pas à inviter un collègue entrepreneur.'
        : 'We will cover real on-site challenges, earning and keeping diaspora client trust, and practical ways to manage projects smarter with Groundwork by Jalla. Feel free to invite another contractor.')
      : (isFr
        ? 'En 1 heure, découvrez comment gérer vos projets plus intelligemment, protéger votre activité et rassurer vos clients. L’inscription prend 20 secondes (session disponible en anglais et français).'
        : 'In 1 practical hour, learn how to manage projects smarter, protect your business, and keep clients confident. Registration takes 20 seconds (English & Français supported).');

  const ctaHtml =
    input.audience === 'registered'
      ? (meetUrl
        ? primaryButton(esc(meetUrl), isFr ? 'Accéder au lien Google Meet' : 'Open Google Meet Link')
        : primaryButton(esc(`${base}/webinar`), isFr ? 'Voir les détails de la session' : 'View Session Details'))
      : primaryButton(esc(registerUrl), isFr ? 'S’inscrire gratuitement (20 sec)' : 'Register to Attend (Free)');

  const detailsCard = `
    <div style="margin:18px 0;padding:15px 18px;background:#f7faf8;border:1px solid #dce9e2;border-radius:12px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#006B5E;">
        ${badgeText}
      </p>
      <p style="margin:0 0 6px;font-size:14px;color:#111;line-height:1.5;">
        <strong>${isFr ? 'Date & heure :' : 'Date & time:'}</strong> ${esc(dateLabel)}
      </p>
      <p style="margin:0;font-size:14px;color:#111;line-height:1.5;">
        <strong>${isFr ? 'Accès :' : 'Access:'}</strong> ${
          input.audience === 'registered'
            ? (meetUrl
              ? `<a href="${esc(meetUrl)}" style="color:#006B5E;font-weight:700;">${esc(meetUrl)}</a>`
              : (isFr ? 'Le lien Google Meet vous sera communiqué avant le démarrage.' : 'Your Google Meet link will be sent ahead of kickoff.'))
            : (isFr ? 'Gratuit · Inscription requise pour recevoir le lien Google Meet.' : 'Free · Quick registration required to receive your Google Meet link.')
        }
      </p>
    </div>
  `;

  const inner = `
    <p style="margin:0 0 14px;font-size:15px;color:#222;line-height:1.6;">${greeting}</p>
    <p style="margin:0 0 14px;font-size:15px;color:#222;line-height:1.6;">${lead}</p>
    ${detailsCard}
    <p style="margin:0 0 18px;font-size:15px;color:#333;line-height:1.6;">${body}</p>
    <div style="margin:4px 0 20px;">${ctaHtml}</div>
    <p style="margin:0;font-size:13px;color:#555;line-height:1.6;">${
      isFr
        ? 'Une question ? Répondez simplement à cet e-mail.'
        : 'Questions or a topic you want us to cover? Simply reply to this email.'
    }</p>
  `;

  const textLines = [
    isFr ? `Bonjour${first ? ` ${first}` : ''},` : `Hi${first ? ` ${first}` : ''},`,
    '',
    `${badgeText} — ${topic}`,
    dateLabel,
    '',
    input.audience === 'registered'
      ? (meetUrl ? `Google Meet: ${meetUrl}` : `Details: ${base}/webinar`)
      : `${isFr ? 'Inscription gratuite' : 'Register free'}: ${registerUrl}`,
  ];

  return {
    subject,
    html: emailShell(input.lang, inner),
    text: textLines.join('\n'),
  };
}
