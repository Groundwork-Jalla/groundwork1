import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin, requireUser } from '../_lib/stripe.js';
import { sendViaResend } from '../_lib/resend-send.js';
import { enrollBroadcastRecipientsIntoLifecycle } from '../_lib/broadcast-lifecycle-enroll.js';
import {
  adminBroadcastHtml,
  adminBroadcastText,
  resolveBroadcastActionUrl,
  resolveBroadcastImageUrl,
} from '../../src/lib/email/admin-broadcast-html.js';
import { senderFor } from '../../src/lib/email/senders.js';

/**
 * Send a custom branded email from `/admin/users` to a selected cohort of registered
 * users (for example, everyone who signed up and has not activated a project yet).
 *
 * ── Security boundaries ──────────────────────────────────────────────────────────────
 * 1. Caller must hold a valid session AND `role = 'admin'` in `user_roles`.
 * 2. Recipients are resolved strictly by `userIds` from Supabase (`profiles` with
 *    `auth.admin.getUserById` fallback) — never raw arbitrary email addresses from the
 *    request body — so this endpoint cannot be used as an open relay.
 * 3. Every message is rendered through `adminBroadcastHtml()` (escaped plain text inside
 *    Groundwork's green email shell), never raw caller HTML.
 * 4. Optional CTA URLs are restricted to Groundwork relative routes or `https://` URLs.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 500;
const PROFILE_CHUNK = 100;
// Stay safely under Resend's 2 requests/second rate limit so larger broadcasts never
// trigger burst 429 errors.
const SEND_CONCURRENCY = 1;
const BATCH_PAUSE_MS = 550;

interface RequestBody {
  operation?: unknown;
  dataBase64?: unknown;
  mimeType?: unknown;
  filename?: unknown;
  userIds?: unknown;
  subject?: unknown;
  message?: unknown;
  lang?: unknown;
  includeActionLink?: unknown;
  actionLabel?: unknown;
  actionPath?: unknown;
  imageUrl?: unknown;
  enrollLifecycleFlow?: unknown;
}

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};
const MAX_FLYER_BYTES = 4 * 1024 * 1024;

interface Recipient {
  id: string;
  email: string;
  fullName: string;
  lang: 'en' | 'fr';
  phone: string | null;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parseUserIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!UUID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length > MAX_RECIPIENTS) return null;
  }
  return out;
}

async function resolveRecipients(
  admin: ReturnType<typeof getSupabaseAdmin>,
  userIds: string[],
): Promise<{ recipients: Recipient[]; skipped: number }> {
  const byId = new Map<string, Recipient>();

  for (let i = 0; i < userIds.length; i += PROFILE_CHUNK) {
    const slice = userIds.slice(i, i + PROFILE_CHUNK);
    const { data } = await admin
      .from('profiles')
      .select('id, email, full_name, preferred_lang, phone')
      .in('id', slice);

    for (const row of (data ?? []) as { id?: string; email?: string; full_name?: string; preferred_lang?: string | null; phone?: string | null }[]) {
      const id = typeof row.id === 'string' ? row.id : '';
      const email = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
      if (!id || !EMAIL_RE.test(email)) continue;
      byId.set(id, {
        id,
        email,
        fullName: typeof row.full_name === 'string' ? row.full_name.trim() : '',
        lang: row.preferred_lang === 'fr' ? 'fr' : 'en',
        phone: typeof row.phone === 'string' && row.phone.trim() ? row.phone.trim() : null,
      });
    }
  }

  // Fallback for accounts whose profile row is absent or missing an email mirror.
  for (const id of userIds) {
    if (byId.has(id)) continue;
    try {
      const { data } = await admin.auth.admin.getUserById(id);
      const u = data?.user;
      const email = typeof u?.email === 'string' ? u.email.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email)) continue;
      const meta = (u?.user_metadata ?? {}) as Record<string, unknown>;
      const fullName = typeof meta.full_name === 'string' ? meta.full_name.trim() : '';
      const phone = typeof meta.phone === 'string' && meta.phone.trim() ? meta.phone.trim() : null;
      byId.set(id, { id, email, fullName, lang: 'en', phone });
    } catch {
      // Unresolvable id — counted as skipped below.
    }
  }

  const seenEmails = new Set<string>();
  const recipients: Recipient[] = [];
  let skipped = 0;
  for (const id of userIds) {
    const rec = byId.get(id);
    if (!rec || seenEmails.has(rec.email)) {
      skipped++;
      continue;
    }
    seenEmails.add(rec.email);
    recipients.push(rec);
  }

  return { recipients, skipped };
}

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
    console.error('[admin-message-users] SUPABASE_SERVICE_ROLE_KEY is not set');
    res.status(500).json({ error: 'Server is not configured' });
    return;
  }

  // Service role bypasses RLS; verify admin role explicitly before touching any user data.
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

  const body = (req.body ?? {}) as RequestBody;

  // Admin flyer upload: stores a broadcast flyer image in public Supabase Storage and returns its https URL.
  if (body.operation === 'upload_flyer') {
    const mimeType = cleanText(body.mimeType, 40).toLowerCase();
    const ext = ALLOWED_IMAGE_MIME[mimeType];
    if (!ext) {
      res.status(400).json({ error: 'unsupported_image_type' });
      return;
    }
    const rawB64 = typeof body.dataBase64 === 'string'
      ? body.dataBase64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim()
      : '';
    if (!rawB64) {
      res.status(400).json({ error: 'image_required' });
      return;
    }
    const buf = Buffer.from(rawB64, 'base64');
    if (buf.length === 0 || buf.length > MAX_FLYER_BYTES) {
      res.status(400).json({ error: 'image_too_large' });
      return;
    }
    let bucket = 'broadcast-media';
    const { data: buckets } = await admin.storage.listBuckets();
    const hasBroadcast = Array.isArray(buckets) && buckets.some((b: { id?: string }) => b.id === bucket);
    if (!hasBroadcast) {
      const created = await admin.storage.createBucket(bucket, {
        public: true,
        fileSizeLimit: MAX_FLYER_BYTES,
        allowedMimeTypes: Object.keys(ALLOWED_IMAGE_MIME),
      });
      if (created.error) {
        // Fallback to existing public bucket if createBucket is restricted.
        bucket = 'agent-outputs';
      }
    }
    const path = `flyers/${Date.now()}-${randomUUID()}.${ext}`;
    const up = await admin.storage.from(bucket).upload(path, buf, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: false,
    });
    if (up.error) {
      console.error('[admin-message-users] flyer upload failed:', up.error.message);
      res.status(500).json({ error: 'image_upload_failed' });
      return;
    }
    const { data: pub } = admin.storage.from(bucket).getPublicUrl(path);
    const publicUrl = resolveBroadcastImageUrl(pub?.publicUrl);
    if (!publicUrl) {
      res.status(500).json({ error: 'image_upload_failed' });
      return;
    }
    res.status(200).json({ ok: true, imageUrl: publicUrl });
    return;
  }

  const userIds = parseUserIds(body.userIds);
  if (!userIds || userIds.length === 0) {
    res.status(400).json({ error: 'recipients_required' });
    return;
  }

  const subject = cleanText(body.subject, 160);
  const message = cleanText(body.message, 8000);
  if (subject.length < 2) {
    res.status(400).json({ error: 'subject_required' });
    return;
  }
  if (message.length < 2) {
    res.status(400).json({ error: 'message_required' });
    return;
  }

  const lang: 'en' | 'fr' = body.lang === 'fr' ? 'fr' : 'en';
  const enrollLifecycleFlow = body.enrollLifecycleFlow === true;
  const includeActionLink = body.includeActionLink !== false;
  const rawActionPath = includeActionLink
    ? (cleanText(body.actionPath, 300) || '/projects/new')
    : null;
  if (includeActionLink && !resolveBroadcastActionUrl(rawActionPath)) {
    res.status(400).json({ error: 'invalid_action_url' });
    return;
  }
  const actionLabel = includeActionLink ? (cleanText(body.actionLabel, 80) || null) : null;
  const rawImageUrl = cleanText(body.imageUrl, 1000);
  const imageUrl = rawImageUrl ? resolveBroadcastImageUrl(rawImageUrl) : null;
  if (rawImageUrl && !imageUrl) {
    res.status(400).json({ error: 'invalid_image_url' });
    return;
  }

  const { recipients, skipped } = await resolveRecipients(admin, userIds);
  if (recipients.length === 0) {
    res.status(400).json({ error: 'no_valid_recipients' });
    return;
  }

  const from = senderFor('other');
  const batchId = randomUUID();
  let sent = 0;
  let failed = 0;
  let quotaExceeded = false;
  const sentRecipients: { id: string; email: string; fullName: string }[] = [];
  const sentFullRecipients: Recipient[] = [];
  const failedRecipients: { id: string; email: string; fullName: string; error: string }[] = [];
  const failures: { email: string; error: string }[] = [];

  for (let i = 0; i < recipients.length; i += SEND_CONCURRENCY) {
    if (quotaExceeded) {
      for (const recipient of recipients.slice(i)) {
        failed++;
        const err = 'resend_429: daily_quota_exceeded';
        failedRecipients.push({ id: recipient.id, email: recipient.email, fullName: recipient.fullName, error: err });
        failures.push({ email: recipient.email, error: err });
      }
      break;
    }

    const wave = recipients.slice(i, i + SEND_CONCURRENCY);
    const results = await Promise.all(wave.map(async recipient => {
      const html = adminBroadcastHtml({
        recipientName: recipient.fullName,
        body: message,
        lang,
        actionLabel,
        actionPath: rawActionPath,
        imageUrl,
        imageAlt: subject,
      });
      const text = adminBroadcastText({
        recipientName: recipient.fullName,
        body: message,
        lang,
        actionLabel,
        actionPath: rawActionPath,
      });
      const result = await sendViaResend({
        from,
        to: recipient.email,
        subject,
        html,
        text,
        idempotencyKey: `admin-msg:${batchId}:${recipient.id}`,
        tags: [{ name: 'kind', value: 'admin_user_message' }],
      });
      return { recipient, result };
    }));

    for (const { recipient, result } of results) {
      if (result.ok) {
        sent++;
        sentRecipients.push({ id: recipient.id, email: recipient.email, fullName: recipient.fullName });
        sentFullRecipients.push(recipient);
      } else {
        failed++;
        const err = result.error ?? 'send_failed';
        if (/quota_exceeded/i.test(err)) quotaExceeded = true;
        failedRecipients.push({ id: recipient.id, email: recipient.email, fullName: recipient.fullName, error: err });
        failures.push({ email: recipient.email, error: err });
      }
    }

    if (!quotaExceeded && i + SEND_CONCURRENCY < recipients.length) {
      await sleep(BATCH_PAUSE_MS);
    }
  }

  // Best-effort per-recipient ledger so /admin/users can distinguish who already received
  // a broadcast from who still needs a resend (even after closing the modal or refreshing).
  try {
    const ledgerRows = [
      ...sentRecipients.map(r => ({
        batch_id: batchId,
        user_id: r.id,
        email: r.email,
        subject,
        lang,
        status: 'sent',
        error: null,
        sent_by: caller.id,
      })),
      ...failedRecipients.map(r => ({
        batch_id: batchId,
        user_id: r.id,
        email: r.email,
        subject,
        lang,
        status: 'failed',
        error: r.error.slice(0, 500),
        sent_by: caller.id,
      })),
    ];
    if (ledgerRows.length > 0) {
      await admin.from('admin_broadcast_deliveries').insert(ledgerRows);
    }
  } catch {
    // Non-blocking if migration 20261201000100_admin_broadcast_deliveries.sql is not yet applied.
  }

  // Optional reactivation hook: enroll successfully-emailed pre-launch/inactive users
  // into the 7-day automated follow-up sequence matching their current stage (starting
  // at Step 2 in 24h so they never receive a duplicate Day-0 email).
  let lifecycleEnrolled = 0;
  if (enrollLifecycleFlow && sentFullRecipients.length > 0) {
    try {
      const outcome = await enrollBroadcastRecipientsIntoLifecycle(admin, sentFullRecipients, subject);
      lifecycleEnrolled = outcome.enrolled;
    } catch {
      // Non-blocking: broadcast delivery already succeeded.
    }
  }

  // Best-effort audit record — never hide a completed send if activity logging is unavailable.
  try {
    await admin.rpc('log_activity', {
      p_project: null,
      p_action: 'admin.users_messaged',
      p_entity_type: null,
      p_entity_id: null,
      p_person: caller.id,
      p_details: {
        batch_id: batchId,
        subject,
        lang,
        requested: userIds.length,
        sent,
        failed,
        skipped,
        quota_exceeded: quotaExceeded,
        enroll_lifecycle_flow: enrollLifecycleFlow,
        lifecycle_enrolled: lifecycleEnrolled,
      },
    });
  } catch {
    // Non-blocking audit log.
  }

  res.status(200).json({
    ok: failed === 0,
    batchId,
    sent,
    failed,
    skipped,
    quotaExceeded,
    lifecycleEnrolled,
    sentRecipients,
    failedRecipients,
    failures,
  });
}
