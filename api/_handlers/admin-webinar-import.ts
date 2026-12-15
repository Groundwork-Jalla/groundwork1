import { getSupabaseAdmin, requireUser } from '../_lib/stripe.js';
import { EMAIL_RE } from '../../src/lib/email/is-valid-email.js';
import { DEFAULT_WEBINAR_SLUG } from '../../src/lib/email/webinar-confirmation-html.js';

interface ImportRowInput {
  email?: unknown;
  fullName?: unknown;
  preferredLang?: unknown;
  whatsappPhone?: unknown;
  city?: unknown;
  specialty?: unknown;
}

interface ImportBody {
  webinarSlug?: unknown;
  source?: unknown;
  rows?: unknown;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;
const MAX_IMPORT_ROWS = 1000;

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanOptional(value: unknown, max: number): string | null {
  const cleaned = cleanText(value, max);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Admin-only bulk import for webinar registrants (e.g. Google Forms responses CSV).
 *
 * Upserts into `webinar_registrations` keyed by `(webinar_slug, lower(email))` without
 * firing duplicate confirmation emails, so imported registrants immediately enter the
 * automated Dec 16-21 `registered` reminder & countdown track (and stop receiving
 * `unregistered` invitations).
 */
export async function handler(req: any, res: any): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const caller = await requireUser(req);
  if (!caller) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }

  let admin: ReturnType<typeof getSupabaseAdmin>;
  try {
    admin = getSupabaseAdmin();
  } catch {
    console.error('[admin-webinar-import] SUPABASE_SERVICE_ROLE_KEY is not set');
    res.status(500).json({ error: 'Server is not configured' });
    return;
  }

  const { data: role } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', caller.id)
    .eq('role', 'admin')
    .maybeSingle();
  if (!role) {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  const body = (req.body ?? {}) as ImportBody;
  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    res.status(400).json({ error: 'rows_required' });
    return;
  }
  if (body.rows.length > MAX_IMPORT_ROWS) {
    res.status(400).json({ error: 'too_many_rows' });
    return;
  }

  const rawSlug = cleanText(body.webinarSlug, 80).toLowerCase();
  const webinarSlug = rawSlug && SLUG_RE.test(rawSlug) ? rawSlug : DEFAULT_WEBINAR_SLUG;
  const utmSource = cleanOptional(body.source, 80) ?? 'google_form';

  // Fetch existing emails for this webinar so we report exact inserted vs updated counts
  const { data: existingRows, error: existingErr } = await admin
    .from('webinar_registrations')
    .select('id, email')
    .eq('webinar_slug', webinarSlug)
    .limit(5000);

  if (existingErr) {
    console.error('[admin-webinar-import] existing lookup failed:', existingErr.message);
    res.status(500).json({ error: 'lookup_failed' });
    return;
  }

  const existingByEmail = new Map<string, string>();
  for (const r of (existingRows ?? []) as { id: string; email: string }[]) {
    existingByEmail.set(r.email.trim().toLowerCase(), r.id);
  }

  const deduped = new Map<
    string,
    {
      email: string;
      fullName: string;
      preferredLang: 'en' | 'fr';
      whatsappPhone: string | null;
      city: string | null;
      specialty: string | null;
    }
  >();
  let skipped = 0;

  for (const raw of body.rows as ImportRowInput[]) {
    const email = cleanText(raw?.email, 200).toLowerCase();
    if (!EMAIL_RE.test(email)) {
      skipped += 1;
      continue;
    }
    const fullName = cleanText(raw?.fullName, 120) || 'Participant';
    const rawLang = cleanText(raw?.preferredLang, 20).toLowerCase();
    const preferredLang: 'en' | 'fr' = rawLang === 'fr' || rawLang.startsWith('fr') ? 'fr' : 'en';

    deduped.set(email, {
      email,
      fullName,
      preferredLang,
      whatsappPhone: cleanOptional(raw?.whatsappPhone, 40),
      city: cleanOptional(raw?.city, 100),
      specialty: cleanOptional(raw?.specialty, 100),
    });
  }

  const nowIso = new Date().toISOString();
  let inserted = 0;
  let updated = 0;
  let failed = 0;

  for (const item of deduped.values()) {
    const existingId = existingByEmail.get(item.email);
    if (existingId) {
      const { error: upErr } = await admin
        .from('webinar_registrations')
        .update({
          full_name: item.fullName,
          preferred_lang: item.preferredLang,
          whatsapp_phone: item.whatsappPhone,
          city: item.city,
          specialty: item.specialty,
          updated_at: nowIso,
        })
        .eq('id', existingId);
      if (upErr) failed += 1;
      else updated += 1;
    } else {
      const { error: insErr } = await admin
        .from('webinar_registrations')
        .insert({
          webinar_slug: webinarSlug,
          preferred_lang: item.preferredLang,
          full_name: item.fullName,
          email: item.email,
          whatsapp_phone: item.whatsappPhone,
          city: item.city,
          specialty: item.specialty,
          utm_source: utmSource,
          utm_campaign: 'dec22_webinar',
        });
      if (insErr) failed += 1;
      else inserted += 1;
    }
  }

  res.status(200).json({
    ok: true,
    inserted,
    updated,
    skipped,
    failed,
    totalProcessed: inserted + updated,
  });
}
