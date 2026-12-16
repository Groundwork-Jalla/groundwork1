import { metaWhatsAppConfig, postMetaMessage } from '../_lib/meta-whatsapp.js';
import { normalisePhone } from '../ghl/_phone.js';
import { whatsappError, whatsappPhone } from '../../shared/whatsapp.js';

/**
 * Deliver a staff reply to the client, through whatever carries that channel today.
 *
 * ── The seam ─────────────────────────────────────────────────────────────────────────
 * The Inbox does not know who delivers a message. It writes the message through 091 and
 * asks for delivery; this decides the provider from the conversation's CHANNEL:
 *
 *     whatsapp → Meta WhatsApp Cloud API (direct Graph API v27.0 — no GoHighLevel)
 *     email    → crm-delivery / Resend   (already its own path)
 *     jalla    → nothing to carry: the client reads it in Groundwork
 *
 * That table is the whole coupling. Switching WhatsApp from GoHighLevel to direct Meta
 * Cloud API is a change to this one arm — not to the Inbox, the composer, `send_message`,
 * or the stored message. The external provider message id (Meta `wamid.*`) is stamped on
 * `project_messages.ghl_message_id` (unique partial index) so retries remain a no-op.
 *
 * ── Why a server action ──────────────────────────────────────────────────────────────
 * `send_message` (091) has already written the row when this is called: the message
 * exists, in the thread, whatever happens next. This only carries it to WhatsApp and
 * records what Meta answered. So a failure here is a *delivery* failure on a message that
 * is still real in Groundwork — never a lost message, and never a silent one: the row is
 * marked `failed` and the caller is told, rather than the UI implying it was sent.
 *
 * ── What it refuses ──────────────────────────────────────────────────────────────────
 *   not an outbound message   an internal note NEVER leaves Groundwork; inbound is theirs
 *   not a whatsapp thread     email and platform threads have their own paths
 *   already carries a msg id  it was delivered; a retry would send it twice
 *   no phone / bsuid          we do not know whose phone this is; nothing is invented
 *
 * Admin-only, on the caller's own token: the browser proves who it is, the service role
 * does the writing.
 */

export async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const messageId = typeof req.body?.messageId === 'string' ? req.body.messageId : '';
  if (!messageId) {
    res.status(400).json({ error: 'messageId is required' });
    return;
  }

  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    res.status(500).json({ error: 'Server is not configured' });
    return;
  }

  const token = String(req.headers?.authorization ?? '').replace(/^Bearer /i, '');
  if (!token) {
    res.status(401).json({ error: 'Sign in required' });
    return;
  }

  const { createClient } = await import('@supabase/supabase-js');
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? key;
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: isAdmin, error: adminErr } = await asCaller.rpc('is_admin');
  if (adminErr || isAdmin !== true) {
    res.status(403).json({ error: 'Admins only' });
    return;
  }

  const svc = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: message, error: msgErr } = await svc
    .from('project_messages')
    .select('id, conversation_id, content, direction, channel, ghl_message_id, status')
    .eq('id', messageId)
    .maybeSingle();
  if (msgErr || !message) {
    res.status(404).json({ error: 'No such message' });
    return;
  }
  if (message.direction !== 'outbound') {
    // An internal note is a note. This is the guarantee the composer's two buttons rest on.
    res.status(200).json({ ok: false, reason: 'not_outbound' });
    return;
  }
  if (message.ghl_message_id) {
    // Already carried. Saying "delivered" again is honest; sending again is not.
    res.status(200).json({ ok: true, alreadyDelivered: true, providerMessageId: message.ghl_message_id });
    return;
  }

  const { data: conversation, error: convErr } = await svc
    .from('conversations')
    .select('id, channel, person_id, subject')
    .eq('id', message.conversation_id)
    .maybeSingle();
  if (convErr || !conversation) {
    res.status(404).json({ error: 'No such conversation' });
    return;
  }
  // ── channel → provider ─────────────────────────────────────────────────────────────
  // One table, and the only place that knows who carries what.
  const PROVIDER_FOR: Record<string, 'meta' | null> = { whatsapp: 'meta', email: null, call: null, jalla: null };
  const provider = PROVIDER_FOR[String(conversation.channel)] ?? null;
  if (!provider) {
    // Not an error: a platform message needs no carrying, and email has its own path.
    res.status(200).json({ ok: false, reason: 'not_deliverable', channel: conversation.channel });
    return;
  }

  const metaCfg = await metaWhatsAppConfig(svc);
  if (!metaCfg || !metaCfg.enabled || !metaCfg.token || !metaCfg.phone_number_id) {
    await svc.from('project_messages').update({ status: 'failed' }).eq('id', messageId);
    res.status(200).json({ ok: false, reason: 'not_configured', detail: whatsappError('connection_disabled') });
    return;
  }

  // Resolve the recipient's WhatsApp phone (or BSUID) directly from Groundwork records:
  // Meta contact row first, then profiles.phone, then conversation.subject for raw numbers.
  let targetPhone: string | null = null;
  let targetBsuid: string | null = null;
  let optedOut = false;

  if (conversation.person_id) {
    const [{ data: waContact }, { data: profile }] = await Promise.all([
      svc.from('communication_whatsapp_contacts')
        .select('phone, bsuid, opted_out_at')
        .eq('user_id', conversation.person_id)
        .eq('phone_number_id', metaCfg.phone_number_id)
        .order('last_message_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      svc.from('profiles')
        .select('phone, country')
        .eq('id', conversation.person_id)
        .maybeSingle(),
    ]);
    if (waContact?.opted_out_at) optedOut = true;
    targetBsuid = (waContact?.bsuid as string | null) ?? null;
    const rawPhone = (waContact?.phone as string | null)
      ?? normalisePhone((profile?.phone as string | null) ?? null, (profile?.country as string | null) ?? null);
    targetPhone = whatsappPhone(rawPhone);
  }
  if (!targetPhone && typeof conversation.subject === 'string') {
    targetPhone = whatsappPhone(conversation.subject);
  }

  if (optedOut) {
    await svc.from('project_messages').update({ status: 'failed' }).eq('id', messageId);
    res.status(200).json({ ok: false, reason: 'provider_rejected', provider, detail: whatsappError('recipient_opted_out') });
    return;
  }
  if (!targetPhone && !targetBsuid) {
    await svc.from('project_messages').update({ status: 'failed' }).eq('id', messageId);
    res.status(200).json({ ok: false, reason: 'no_contact' });
    return;
  }
  if (metaCfg.mode === 'test' && (!targetPhone || !metaCfg.test_recipients.includes(targetPhone))) {
    await svc.from('project_messages').update({ status: 'failed' }).eq('id', messageId);
    res.status(200).json({ ok: false, reason: 'provider_rejected', provider, detail: whatsappError('test_recipient_required') });
    return;
  }

  const sent = await postMetaMessage(metaCfg, messageId, {
    ...(targetPhone ? { to: targetPhone } : { recipient: targetBsuid }),
    type: 'text',
    text: { preview_url: false, body: String(message.content ?? '') },
  });

  if (sent.status === 'failed') {
    await svc.from('project_messages').update({ status: 'failed' }).eq('id', messageId);
    const code = sent.error ?? 'whatsapp_unavailable';
    console.error('[conversation-deliver] Meta refused the WhatsApp send:', code);
    res.status(200).json({
      ok: false,
      reason: 'provider_rejected',
      provider,
      detail: code === 'meta_131047'
        ? 'The 24-hour WhatsApp reply window is closed. Use "Send template" to message this contact.'
        : whatsappError(code),
    });
    return;
  }

  // Delivered (or accepted by Meta). Stamp the Meta wamid.* so retries stay a no-op.
  const providerMessageId = sent.providerId ?? null;
  const { error: stampErr } = await svc.from('project_messages').update({
    status: 'sent',
    ...(providerMessageId ? { ghl_message_id: providerMessageId, ghl_synced_at: new Date().toISOString() } : {}),
  }).eq('id', messageId);
  if (stampErr) console.warn('[conversation-deliver] sent but not stamped:', stampErr.message);

  res.status(200).json({
    ok: true,
    provider,
    providerMessageId,
    stamped: !stampErr,
  });
}
