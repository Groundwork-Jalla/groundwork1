import { emailShell, esc, primaryButton } from './shell.js';
import { siteUrl } from '../site-url.js';

export const DEFAULT_WEBINAR_SLUG = 'contractors-2026-12-22';

export interface WebinarConfirmationInput {
  fullName: string;
  lang: 'en' | 'fr';
  meetUrl?: string | null;
  timeLabelEn?: string | null;
  timeLabelFr?: string | null;
  site?: string;
}

function firstNameOf(fullName: string): string {
  const clean = fullName.trim();
  if (!clean) return '';
  return clean.split(/\s+/)[0] ?? '';
}

export function webinarConfirmationSubject(lang: 'en' | 'fr'): string {
  return lang === 'fr'
    ? 'Inscription confirmée — Session en direct Groundwork (22 déc. 2026)'
    : 'You’re registered — Groundwork Contractor Live Session (Dec 22, 2026)';
}

export function buildWebinarConfirmationHtml(input: WebinarConfirmationInput): string {
  const first = firstNameOf(input.fullName);
  const isFr = input.lang === 'fr';
  const base = (input.site || siteUrl()).replace(/\/+$/, '');
  const meetUrl = input.meetUrl && /^https:\/\//i.test(input.meetUrl.trim()) ? input.meetUrl.trim() : null;
  const dateLabel = isFr
    ? (input.timeLabelFr?.trim() || 'Mardi 22 décembre 2026 · 1 heure (en ligne)')
    : (input.timeLabelEn?.trim() || 'Tuesday, December 22, 2026 · 1 hour (live online)');

  const greeting = isFr
    ? `Bonjour${first ? ` ${esc(first)}` : ''},`
    : `Hi${first ? ` ${esc(first)}` : ''},`;

  const intro = isFr
    ? 'Votre place pour la <strong>Session en direct Groundwork pour Entrepreneurs</strong> est confirmée.'
    : 'Your seat for the <strong>Groundwork Contractor Live Session</strong> is confirmed.';

  const detailsCard = `
    <div style="margin:20px 0;padding:16px 18px;background:#f7faf8;border:1px solid #dce9e2;border-radius:12px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0f5132;">
        ${isFr ? 'Détails de la session' : 'Session details'}
      </p>
      <p style="margin:0 0 6px;font-size:14px;color:#111;line-height:1.5;">
        <strong>${isFr ? 'Date :' : 'Date:'}</strong> ${esc(dateLabel)}
      </p>
      <p style="margin:0 0 6px;font-size:14px;color:#111;line-height:1.5;">
        <strong>${isFr ? 'Langue enregistrée :' : 'Registered language:'}</strong> ${isFr ? 'Français' : 'English'}
      </p>
      <p style="margin:0;font-size:14px;color:#111;line-height:1.5;">
        <strong>${isFr ? 'Accès :' : 'Access:'}</strong> ${
          meetUrl
            ? `<a href="${esc(meetUrl)}" style="color:#0f5132;font-weight:600;">${isFr ? 'Lien Google Meet' : 'Google Meet link'}</a>`
            : (isFr
              ? 'Le lien Google Meet et les rappels vous seront envoyés avant le début de la session.'
              : 'Your Google Meet link and session reminders will be sent ahead of the live session.')
        }
      </p>
    </div>
  `;

  const body = isFr
    ? 'Nous aborderons les défis concrets des chantiers, la transparence avec les propriétaires et comment Groundwork by Jalla vous aide à structurer vos projets, vos étapes et vos paiements.'
    : 'We will discuss real business challenges contractors face on active builds, building trust with homeowners, and how Groundwork by Jalla helps organize stages, updates, and documentation.';

  const cta = meetUrl
    ? primaryButton(esc(meetUrl), isFr ? 'Enregistrer le lien de la session' : 'Save session link')
    : primaryButton(esc(`${base}/contractor-signup`), isFr ? 'Découvrir Groundwork' : 'Explore Groundwork');

  const closing = isFr
    ? 'Vous avez une question ou un sujet à aborder pendant la session ? Répondez simplement à cet e-mail.'
    : 'Have a question or topic you want us to cover live? Just reply to this email.';

  const inner = `
    <p style="margin:0 0 14px;font-size:15px;color:#222;line-height:1.6;">${greeting}</p>
    <p style="margin:0 0 14px;font-size:15px;color:#222;line-height:1.6;">${intro}</p>
    ${detailsCard}
    <p style="margin:0 0 18px;font-size:15px;color:#333;line-height:1.6;">${body}</p>
    <div style="margin:4px 0 20px;">${cta}</div>
    <p style="margin:0;font-size:14px;color:#555;line-height:1.6;">${closing}</p>
  `;

  return emailShell(input.lang, inner);
}

export function buildWebinarConfirmationText(input: WebinarConfirmationInput): string {
  const first = firstNameOf(input.fullName);
  const isFr = input.lang === 'fr';
  const base = (input.site || siteUrl()).replace(/\/+$/, '');
  const meetUrl = input.meetUrl && /^https:\/\//i.test(input.meetUrl.trim()) ? input.meetUrl.trim() : null;
  const dateLabel = isFr
    ? (input.timeLabelFr?.trim() || 'Mardi 22 décembre 2026 · 1 heure (en ligne)')
    : (input.timeLabelEn?.trim() || 'Tuesday, December 22, 2026 · 1 hour (live online)');

  if (isFr) {
    return [
      `Bonjour${first ? ` ${first}` : ''},`,
      '',
      'Votre place pour la Session en direct Groundwork pour Entrepreneurs est confirmée.',
      '',
      `Date : ${dateLabel}`,
      'Langue enregistrée : Français',
      meetUrl
        ? `Lien Google Meet : ${meetUrl}`
        : 'Le lien Google Meet et vos rappels vous seront envoyés avant la session.',
      '',
      `Découvrir Groundwork : ${base}/contractor-signup`,
    ].join('\n');
  }

  return [
    `Hi${first ? ` ${first}` : ''},`,
    '',
    'Your seat for the Groundwork Contractor Live Session is confirmed.',
    '',
    `Date: ${dateLabel}`,
    'Registered language: English',
    meetUrl
      ? `Google Meet link: ${meetUrl}`
      : 'Your Google Meet link and reminders will be sent ahead of the session.',
    '',
    `Explore Groundwork: ${base}/contractor-signup`,
  ].join('\n');
}
