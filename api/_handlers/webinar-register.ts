import { getSupabaseAdmin } from '../_lib/stripe.js';
import { sendViaResend } from '../_lib/resend-send.js';
import { EMAIL_RE } from '../../src/lib/email/is-valid-email.js';
import { senderFor } from '../../src/lib/email/senders.js';
import {
  DEFAULT_WEBINAR_SLUG,
  buildWebinarConfirmationHtml,
  buildWebinarConfirmationText,
  webinarConfirmationSubject,
} from '../../src/lib/email/webinar-confirmation-html.js';

interface WebinarRegisterBody {
  webinarSlug?: unknown;
  preferredLang?: unknown;
  fullName?: unknown;
  email?: unknown;
  whatsappPhone?: unknown;
  companyName?: unknown;
  city?: unknown;
  specialty?: unknown;
  biggestChallenge?: unknown;
  utmSource?: unknown;
  utmMedium?: unknown;
  utmCampaign?: unknown;
  website?: unknown; // Honeypot field
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanOptional(value: unknown, max: number): string | null {
  const cleaned = cleanText(value, max);
  return cleaned.length > 0 ? cleaned : null;
}

export async function handler(req: any, res: any): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = (req.body ?? {}) as WebinarRegisterBody;

  // Quietly absorb automated spam filling the hidden honeypot field.
  if (cleanText(body.website, 200)) {
    res.status(200).json({ ok: true, alreadyRegistered: false, emailSent: false, lang: 'en' });
    return;
  }

  const rawLang = typeof body.preferredLang === 'string' ? body.preferredLang.trim().toLowerCase() : '';
  if (rawLang !== 'en' && rawLang !== 'fr') {
    res.status(400).json({ error: 'invalid_language' });
    return;
  }
  const preferredLang: 'en' | 'fr' = rawLang;

  const fullName = cleanText(body.fullName, 120);
  if (fullName.length < 2) {
    res.status(400).json({ error: 'name_required' });
    return;
  }

  const email = cleanText(body.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'invalid_email' });
    return;
  }

  const rawSlug = cleanText(body.webinarSlug, 80).toLowerCase();
  const webinarSlug = rawSlug && SLUG_RE.test(rawSlug) ? rawSlug : DEFAULT_WEBINAR_SLUG;

  let admin: ReturnType<typeof getSupabaseAdmin>;
  try {
    admin = getSupabaseAdmin();
  } catch {
    console.error('[webinar-register] SUPABASE_SERVICE_ROLE_KEY is not set');
    res.status(500).json({ error: 'server_not_configured' });
    return;
  }

  const whatsappPhone = cleanOptional(body.whatsappPhone, 40);
  const companyName = cleanOptional(body.companyName, 120);
  const city = cleanOptional(body.city, 100);
  const specialty = cleanOptional(body.specialty, 100);
  const biggestChallenge = cleanOptional(body.biggestChallenge, 600);
  const utmSource = cleanOptional(body.utmSource, 80);
  const utmMedium = cleanOptional(body.utmMedium, 80);
  const utmCampaign = cleanOptional(body.utmCampaign, 120);

  // Check if this email already registered for this webinar so we update cleanly
  // and never double-send the confirmation email.
  const { data: existing, error: lookupErr } = await admin
    .from('webinar_registrations')
    .select('id, confirmation_email_sent_at')
    .eq('webinar_slug', webinarSlug)
    .ilike('email', email)
    .maybeSingle();

  if (lookupErr) {
    console.error('[webinar-register] lookup failed:', lookupErr.message);
    res.status(500).json({ error: 'registration_unavailable' });
    return;
  }

  const nowIso = new Date().toISOString();
  let registrationId: string;
  let alreadyRegistered = false;
  let alreadyEmailed = false;

  if (existing?.id) {
    alreadyRegistered = true;
    alreadyEmailed = Boolean(existing.confirmation_email_sent_at);
    registrationId = String(existing.id);

    const { error: updateErr } = await admin
      .from('webinar_registrations')
      .update({
        preferred_lang: preferredLang,
        full_name: fullName,
        whatsapp_phone: whatsappPhone,
        company_name: companyName,
        city,
        specialty,
        biggest_challenge: biggestChallenge,
        updated_at: nowIso,
      })
      .eq('id', registrationId);

    if (updateErr) {
      console.error('[webinar-register] update failed:', updateErr.message);
      res.status(500).json({ error: 'registration_save_failed' });
      return;
    }
  } else {
    const { data: inserted, error: insertErr } = await admin
      .from('webinar_registrations')
      .insert({
        webinar_slug: webinarSlug,
        preferred_lang: preferredLang,
        full_name: fullName,
        email,
        whatsapp_phone: whatsappPhone,
        company_name: companyName,
        city,
        specialty,
        biggest_challenge: biggestChallenge,
        utm_source: utmSource,
        utm_medium: utmMedium,
        utm_campaign: utmCampaign,
      })
      .select('id')
      .single();

    if (insertErr || !inserted?.id) {
      console.error('[webinar-register] insert failed:', insertErr?.message);
      res.status(500).json({ error: 'registration_save_failed' });
      return;
    }
    registrationId = String(inserted.id);
  }

  let emailSent = false;
  if (!alreadyEmailed) {
    const meetUrl = process.env.WEBINAR_MEET_URL ?? null;
    const timeLabelEn = process.env.WEBINAR_TIME_LABEL_EN ?? null;
    const timeLabelFr = process.env.WEBINAR_TIME_LABEL_FR ?? null;
    const subject = webinarConfirmationSubject(preferredLang);
    const html = buildWebinarConfirmationHtml({
      fullName,
      lang: preferredLang,
      meetUrl,
      timeLabelEn,
      timeLabelFr,
    });
    const text = buildWebinarConfirmationText({
      fullName,
      lang: preferredLang,
      meetUrl,
      timeLabelEn,
      timeLabelFr,
    });

    const mailRes = await sendViaResend({
      from: senderFor('other'),
      to: email,
      subject,
      html,
      text,
      idempotencyKey: `webinar/${webinarSlug}/${email}`,
      tags: [
        { name: 'kind', value: 'webinar_confirmation' },
        { name: 'webinar', value: webinarSlug },
        { name: 'lang', value: preferredLang },
      ],
    });

    if (mailRes.ok) {
      emailSent = true;
      await admin
        .from('webinar_registrations')
        .update({
          confirmation_email_sent_at: new Date().toISOString(),
          confirmation_email_id: mailRes.messageId ?? null,
        })
        .eq('id', registrationId);
    } else {
      console.error('[webinar-register] confirmation email failed:', mailRes.error);
    }
  }

  res.status(200).json({
    ok: true,
    id: registrationId,
    alreadyRegistered,
    emailSent: emailSent || alreadyEmailed,
    lang: preferredLang,
  });
}
