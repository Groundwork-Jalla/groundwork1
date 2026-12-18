import { createHash, randomBytes } from 'node:crypto';
import { getSupabaseAdmin, requireUser } from '../_lib/stripe.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function cleanString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Public (signed-out) Live Chat API endpoint.
 *
 * Signed-in users talk directly to Supabase with RLS + Realtime; public website
 * visitors authenticate per-session using an opaque 32-byte token whose SHA-256
 * hash is stored on `live_chat_sessions.visitor_token_hash`. Internal staff notes
 * (`sender_type = 'internal'`) are strictly excluded from every public query.
 */
export async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    res.status(405).end();
    return;
  }

  try {
    const svc = getSupabaseAdmin();

    if (req.method === 'GET') {
      const { data, error } = await svc
        .from('live_chat_settings')
        .select('online, greeting_en, greeting_fr, away_message_en, away_message_fr')
        .eq('id', true)
        .maybeSingle();
      if (error && !['42P01', 'PGRST205'].includes(error.code ?? '')) {
        res.status(503).json({ error: 'live_chat_unavailable' });
        return;
      }
      res.status(200).json({
        online: data?.online ?? true,
        greetingEn: data?.greeting_en ?? 'Hi! How can we help with your build today?',
        greetingFr: data?.greeting_fr ?? 'Bonjour ! Comment pouvons-nous vous aider pour votre chantier ?',
        awayEn: data?.away_message_en ?? 'Our team is currently away. Leave your message and we will reply shortly.',
        awayFr: data?.away_message_fr ?? 'Notre équipe est momentanément absente. Laissez votre message et nous vous répondrons rapidement.',
      });
      return;
    }

    const body = req.body ?? {};
    const op = cleanString(body.operation, 32);

    // Admin-only EN <-> FR translation for Live Chat messages & reply drafts.
    if (op === 'translate') {
      const caller = await requireUser(req);
      if (!caller) { res.status(401).json({ error: 'not_signed_in' }); return; }
      const { data: role } = await svc
        .from('user_roles')
        .select('role')
        .eq('user_id', caller.id)
        .eq('role', 'admin')
        .maybeSingle();
      if (!role) { res.status(403).json({ error: 'admins_only' }); return; }

      const text = cleanString(body.text, 4000);
      const targetLang = body.targetLang === 'fr' ? 'fr' : 'en';
      if (!text) { res.status(400).json({ error: 'text_required' }); return; }

      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      if (!apiKey) { res.status(503).json({ error: 'translation_not_configured' }); return; }

      const targetName = targetLang === 'fr' ? 'French' : 'English';
      const models = [
        process.env.TRANSLATE_MODEL?.trim(),
        'claude-haiku-4-5-20251001',
        'claude-sonnet-4-6',
      ].filter((m): m is string => Boolean(m));

      let translatedText = '';
      for (const model of models) {
        const resp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 1200,
            system: `You are a professional translator for Groundwork by Jalla, a residential construction management platform serving diaspora homeowners and contractors in Cameroon. Translate the user's message naturally and accurately into ${targetName}. Return ONLY the translated text with no quotes, preamble, or explanation.`,
            messages: [{ role: 'user', content: text }],
          }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!resp.ok) continue;
        const json = await resp.json().catch(() => null) as { content?: { type?: string; text?: string }[] } | null;
        const out = (json?.content ?? [])
          .filter(c => c.type === 'text' && typeof c.text === 'string')
          .map(c => c.text)
          .join('')
          .trim();
        if (out) { translatedText = out; break; }
      }

      if (!translatedText) {
        res.status(503).json({ error: 'translation_unavailable' });
        return;
      }
      res.status(200).json({ ok: true, translatedText, targetLang });
      return;
    }

    if (op === 'start') {
      const name = cleanString(body.name, 120);
      const email = cleanString(body.email, 200).toLowerCase();
      const message = cleanString(body.message, 4000);
      const topic = cleanString(body.topic, 60) || null;
      const pagePath = cleanString(body.pagePath, 240) || '/';
      const lang = body.lang === 'fr' ? 'fr' : 'en';

      if (name.length < 2) { res.status(400).json({ error: 'name_required' }); return; }
      if (!EMAIL.test(email)) { res.status(400).json({ error: 'invalid_email' }); return; }
      if (!message) { res.status(400).json({ error: 'message_required' }); return; }

      // Rate guard: max 5 unauthenticated chat starts per email per hour.
      const oneHourAgo = new Date(Date.now() - 3_600_000).toISOString();
      const recentStarts = await svc
        .from('live_chat_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('visitor_email', email)
        .is('user_id', null)
        .gte('created_at', oneHourAgo);
      if ((recentStarts.count ?? 0) >= 5) {
        res.status(429).json({ error: 'rate_limited' });
        return;
      }

      const visitorToken = randomBytes(32).toString('hex');
      const tokenHash = hashToken(visitorToken);

      // Never link `user_id` on unauthenticated visitor sessions from an unverified email:
      // otherwise an anonymous caller holding `visitorToken` would retain read/write access
      // once the email owner signs in.
      const created = await svc
        .from('live_chat_sessions')
        .insert({
          visitor_token_hash: tokenHash,
          user_id: null,
          visitor_name: name,
          visitor_email: email,
          visitor_role: 'visitor',
          topic,
          page_path: pagePath,
          lang,
          status: 'waiting_on_us',
        })
        .select('id, status, visitor_name, visitor_email, topic, page_path, lang, last_message_at, unread_for_user')
        .single();

      if (created.error || !created.data) {
        res.status(503).json({ error: 'live_chat_start_failed' });
        return;
      }

      const insertedMsg = await svc
        .from('live_chat_messages')
        .insert({
          session_id: created.data.id,
          sender_type: 'user',
          sender_name: name,
          body: message,
        })
        .select('id, session_id, sender_type, sender_name, body, created_at')
        .single();

      if (insertedMsg.error || !insertedMsg.data) {
        res.status(503).json({ error: 'live_chat_send_failed' });
        return;
      }

      res.status(200).json({
        ok: true,
        sessionId: created.data.id,
        visitorToken,
        session: created.data,
        messages: [insertedMsg.data],
      });
      return;
    }

    if (op === 'poll' || op === 'send') {
      const sessionId = cleanString(body.sessionId, 64);
      const visitorToken = cleanString(body.visitorToken, 128);
      if (!UUID.test(sessionId) || visitorToken.length < 32) {
        res.status(401).json({ error: 'invalid_session' });
        return;
      }
      const tokenHash = hashToken(visitorToken);
      const sessRes = await svc
        .from('live_chat_sessions')
        .select('id, status, visitor_name, visitor_email, topic, page_path, lang, last_message_at, unread_for_user')
        .eq('id', sessionId)
        .eq('visitor_token_hash', tokenHash)
        .maybeSingle();

      if (sessRes.error || !sessRes.data) {
        res.status(401).json({ error: 'invalid_session' });
        return;
      }

      if (op === 'send') {
        const message = cleanString(body.message, 4000);
        if (!message) { res.status(400).json({ error: 'message_required' }); return; }

        // Basic per-session rate guard: max 20 messages per minute
        const oneMinAgo = new Date(Date.now() - 60_000).toISOString();
        const recent = await svc
          .from('live_chat_messages')
          .select('id', { count: 'exact', head: true })
          .eq('session_id', sessionId)
          .eq('sender_type', 'user')
          .gte('created_at', oneMinAgo);
        if ((recent.count ?? 0) >= 20) {
          res.status(429).json({ error: 'rate_limited' });
          return;
        }

        const inserted = await svc
          .from('live_chat_messages')
          .insert({
            session_id: sessionId,
            sender_type: 'user',
            sender_name: sessRes.data.visitor_name || 'Visitor',
            body: message,
          })
          .select('id, session_id, sender_type, sender_name, body, created_at')
          .single();

        if (inserted.error || !inserted.data) {
          res.status(503).json({ error: 'live_chat_send_failed' });
          return;
        }
        res.status(200).json({ ok: true, message: inserted.data });
        return;
      }

      // op === 'poll'
      const msgsRes = await svc
        .from('live_chat_messages')
        .select('id, session_id, sender_type, sender_name, body, created_at')
        .eq('session_id', sessionId)
        .neq('sender_type', 'internal')
        .order('created_at', { ascending: true })
        .limit(200);

      if (msgsRes.error) {
        res.status(503).json({ error: 'live_chat_poll_failed' });
        return;
      }

      if ((sessRes.data.unread_for_user ?? 0) > 0 && body.markRead === true) {
        await svc.from('live_chat_sessions').update({ unread_for_user: 0 }).eq('id', sessionId);
      }

      res.status(200).json({
        ok: true,
        session: sessRes.data,
        messages: msgsRes.data ?? [],
      });
      return;
    }

    res.status(400).json({ error: 'unknown_operation' });
  } catch {
    res.status(500).json({ error: 'live_chat_unavailable' });
  }
}
