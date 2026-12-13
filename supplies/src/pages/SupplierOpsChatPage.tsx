import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  Phone,
  RefreshCw,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/i18n';
import {
  fetchProcurementMessages,
  fetchSupplierRfqs,
  sendProcurementMessage,
  type ProcurementMessage,
  type ProcurementRfq,
} from '@/lib/procurement';
import { uploadSupplierAsset } from '@/lib/suppliers';

const VOICE_TOKEN_RE = /^\[voice-note:(https?:\/\/[^\]]+)\](?:\s*(.*))?$/i;

const OPS_PHONE_RAW = String(import.meta.env.VITE_OPS_PHONE ?? '+237650000000').trim();
const OPS_WHATSAPP_RAW = String(import.meta.env.VITE_OPS_WHATSAPP ?? OPS_PHONE_RAW).trim();

function digitsOnly(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

function buildWhatsAppUrl(phone: string, text: string): string {
  const bare = digitsOnly(phone);
  const encoded = encodeURIComponent(text);
  return bare ? `https://wa.me/${bare}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseMessageContent(body: string): { voiceUrl: string | null; text: string } {
  const match = VOICE_TOKEN_RE.exec(body.trim());
  if (!match) return { voiceUrl: null, text: body };
  return { voiceUrl: match[1] ?? null, text: (match[2] ?? '').trim() };
}

export default function SupplierOpsChatPage() {
  const { user, mySupplier } = useAuth();
  const { isFr } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rfqs, setRfqs] = useState<ProcurementRfq[]>([]);
  const [selectedRequestId, setSelectedRequestId] = useState<string>(searchParams.get('request') ?? '');
  const [messages, setMessages] = useState<ProcurementMessage[]>([]);
  const [loadingRfqs, setLoadingRfqs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);

  const activeRfq = rfqs.find(r => r.request_id === selectedRequestId) ?? rfqs[0] ?? null;
  const effectiveRequestId = activeRfq?.request_id ?? '';
  const senderDisplayName =
    mySupplier?.trade_name || mySupplier?.legal_name || user?.email?.split('@')[0] || 'Supplier';

  const loadRfqs = useCallback(async () => {
    if (!mySupplier?.id) {
      setLoadingRfqs(false);
      return;
    }
    setLoadingRfqs(true);
    try {
      const list = await fetchSupplierRfqs(mySupplier.id);
      setRfqs(list);
      setSelectedRequestId(prev => {
        if (prev && list.some(r => r.request_id === prev)) return prev;
        return list[0]?.request_id ?? '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load procurement threads.');
    } finally {
      setLoadingRfqs(false);
    }
  }, [mySupplier?.id]);

  const loadMessages = useCallback(async (requestId: string) => {
    if (!requestId) {
      setMessages([]);
      return;
    }
    setLoadingMsgs(true);
    try {
      const list = await fetchProcurementMessages(requestId);
      setMessages(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load messages.');
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    void loadRfqs();
  }, [loadRfqs]);

  useEffect(() => {
    if (effectiveRequestId) {
      void loadMessages(effectiveRequestId);
    } else {
      setMessages([]);
    }
  }, [effectiveRequestId, loadMessages]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  function selectThread(requestId: string) {
    setSelectedRequestId(requestId);
    setSearchParams({ request: requestId }, { replace: true });
    setError(null);
    setNotice(null);
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveRequestId || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const created = await sendProcurementMessage({
        requestId: effectiveRequestId,
        senderRole: 'supplier',
        senderName: senderDisplayName,
        visibility: 'supplier_ops',
        body: draft.trim(),
      });
      setMessages(prev => [...prev, created]);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  async function uploadAndSendVoiceBlob(blob: Blob, durationSec: number) {
    if (!effectiveRequestId) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      const audioFile = new File([blob], `voice-note-${Date.now()}.${ext}`, {
        type: blob.type || 'audio/webm',
      });
      const url = await uploadSupplierAsset(`voice-notes/${effectiveRequestId}`, audioFile);
      const caption = isFr
        ? `Note vocale (${formatTimer(durationSec)})`
        : `Voice note (${formatTimer(durationSec)})`;
      const created = await sendProcurementMessage({
        requestId: effectiveRequestId,
        senderRole: 'supplier',
        senderName: senderDisplayName,
        visibility: 'supplier_ops',
        body: `[voice-note:${url}] ${caption}`,
      });
      setMessages(prev => [...prev, created]);
      setNotice(isFr ? 'Note vocale envoyée à Groundwork Ops.' : 'Voice note sent to Groundwork Ops.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send voice note.');
    } finally {
      setSending(false);
    }
  }

  async function startVoiceRecording() {
    if (!effectiveRequestId) {
      setError(
        isFr
          ? 'Sélectionnez d’abord un appel d’offres actif ou utilisez Appel / WhatsApp ci-dessus.'
          : 'Select an active RFQ thread first, or use Call / WhatsApp above.',
      );
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError(
        isFr
          ? 'L’enregistrement vocal n’est pas pris en charge sur cet appareil. Utilisez Appel ou WhatsApp.'
          : 'Voice recording is not supported on this device. Use Call or WhatsApp instead.',
      );
      return;
    }

    setError(null);
    setNotice(null);
    cancelRecordingRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m));
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);

      chunksRef.current = [];
      let elapsed = 0;
      setRecordSeconds(0);

      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach(t => t.stop());
        streamRef.current = null;
        setRecording(false);

        if (cancelRecordingRef.current || chunksRef.current.length === 0) {
          chunksRef.current = [];
          return;
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        void uploadAndSendVoiceBlob(blob, Math.max(1, elapsed));
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        elapsed += 1;
        setRecordSeconds(elapsed);
      }, 1000);
    } catch (err) {
      setError(
        isFr
          ? `Accès au microphone refusé (${err instanceof Error ? err.message : 'permission'}).`
          : `Microphone permission required (${err instanceof Error ? err.message : 'denied'}).`,
      );
    }
  }

  function stopVoiceRecording(cancel = false) {
    cancelRecordingRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  }

  const opsWhatsAppText = isFr
    ? `Bonjour Groundwork Ops, ici ${senderDisplayName}${activeRfq?.request?.request_number ? ` (Demande ${activeRfq.request.request_number})` : ''}.`
    : `Hello Groundwork Ops, this is ${senderDisplayName}${activeRfq?.request?.request_number ? ` regarding ${activeRfq.request.request_number}` : ''}.`;

  return (
    <div className="space-y-5">
      {/* Header + Direct Call / WhatsApp Bar */}
      <section className="card-dark-grad rounded-2xl p-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1 text-[11px] font-bold text-[#B9DDD7]">
              <MessageSquare className="size-3.5" />
              {isFr ? 'Canal Direct Admin Ops ↔ Fournisseur' : 'Direct Admin Ops ↔ Supplier Desk'}
            </span>
            <h1 className="mt-2 text-2xl font-black tracking-tight">
              {isFr ? 'Messagerie Ops, Vocal & WhatsApp' : 'Ops Chat, Voice Notes & Calls'}
            </h1>
            <p className="mt-1 text-xs text-white/80">
              {isFr
                ? 'Échangez par message, note vocale, appel téléphonique ou WhatsApp avec l’équipe Groundwork Procurement Ops.'
                : 'Coordinate RFQs, specs, and dispatch directly with Groundwork Procurement Ops via chat, voice notes, phone call, or WhatsApp.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={`tel:${OPS_PHONE_RAW.replace(/\s+/g, '')}`}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-4 text-xs font-extrabold text-[#122D2B] shadow-xs hover:bg-[#E6F3F1]"
            >
              <Phone className="size-4 text-[#006B5E]" />
              {isFr ? 'Appeler Ops' : 'Call Ops'}
            </a>
            <a
              href={buildWhatsAppUrl(OPS_WHATSAPP_RAW, opsWhatsAppText)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#25D366] px-4 text-xs font-extrabold text-[#0B2A1A] shadow-xs hover:bg-[#22C35E]"
            >
              <MessageCircle className="size-4" />
              WhatsApp Ops
            </a>
          </div>
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-[#B9DDD7] bg-[#E6F3F1] px-4 py-3 text-xs font-bold text-[#006B5E]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-4 py-3 text-xs font-bold text-[#B42318]">
          {error}
        </div>
      )}

      {loadingRfqs ? (
        <div className="flex justify-center py-14 text-[#6F7F7D]">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : rfqs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E5E1] bg-white p-8 text-center space-y-3">
          <MessageSquare className="mx-auto size-9 text-[#006B5E]" />
          <h2 className="text-sm font-black text-[#122D2B]">
            {isFr ? 'Aucun fil d’appel d’offres actif pour le moment' : 'No active RFQ chat threads yet'}
          </h2>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-[#6F7F7D]">
            {isFr
              ? 'Dès que Groundwork Ops vous envoie un appel d’offres, le fil de chat et les notes vocales liés à la commande apparaîtront ici. En attendant, vous pouvez appeler ou écrire sur WhatsApp.'
              : 'As soon as Groundwork Ops assigns an RFQ to your depot, the order chat & voice note thread appears here. Need help with KYB or stock right now? Use Call Ops or WhatsApp Ops above.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left: RFQ Threads */}
          <aside className="rounded-2xl border border-[#E2E5E1] bg-white p-3 space-y-1.5">
            <div className="px-2 pb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[#6F7F7D]">
              {isFr ? 'Fils RFQ & Commandes' : 'RFQ & Order Threads'}
            </div>
            {rfqs.map(rfq => {
              const isSelected = rfq.request_id === effectiveRequestId;
              return (
                <button
                  key={rfq.id}
                  type="button"
                  onClick={() => selectThread(rfq.request_id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-[#006B5E] bg-[#E6F3F1] text-[#122D2B]'
                      : 'border-transparent bg-[#F6F7F4] text-[#4A5A58] hover:border-[#E2E5E1]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-xs font-black text-[#122D2B]">
                      {rfq.request?.request_number || rfq.request_id.slice(0, 8)}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-[#006B5E]">
                      {rfq.status}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[11.5px] font-semibold">
                    {rfq.request?.city} · {rfq.request?.delivery_address}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Right: Active Conversation + Voice Recorder */}
          <section className="flex flex-col rounded-2xl border border-[#E2E5E1] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E5E1] px-4 py-3">
              <div>
                <div className="mono text-xs font-black text-[#122D2B]">
                  {activeRfq?.request?.request_number} · {activeRfq?.request?.city}
                </div>
                <div className="text-[11px] text-[#6F7F7D]">
                  {isFr ? 'Canal privé Groundwork Procurement Ops' : 'Private channel with Groundwork Procurement Ops'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => effectiveRequestId && void loadMessages(effectiveRequestId)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E2E5E1] px-2.5 text-[11px] font-bold text-[#122D2B] hover:bg-[#F6F7F4]"
              >
                <RefreshCw className={`size-3.5 ${loadingMsgs ? 'animate-spin' : ''}`} />
                {isFr ? 'Actualiser' : 'Refresh'}
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 min-h-[280px] max-h-[460px] bg-[#FAFBF9]">
              {loadingMsgs && messages.length === 0 ? (
                <div className="flex justify-center py-10 text-[#6F7F7D]">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              ) : messages.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6F7F7D]">
                  {isFr
                    ? 'Aucun message pour cet appel d’offres. Envoyez un texte ou une note vocale ci-dessous.'
                    : 'No messages on this RFQ yet. Send a quick note or record a voice note below.'}
                </div>
              ) : (
                messages.map(msg => {
                  const isMine = msg.sender_user_id === user?.id || msg.sender_role === 'supplier';
                  const { voiceUrl, text } = parseMessageContent(msg.body);
                  return (
                    <div key={msg.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs ${
                          isMine
                            ? 'bg-[#122D2B] text-white'
                            : 'border border-[#E2E5E1] bg-white text-[#122D2B]'
                        }`}
                      >
                        <div className={`mb-1 flex items-center justify-between gap-3 text-[10px] font-bold ${isMine ? 'text-[#89DFCE]' : 'text-[#006B5E]'}`}>
                          <span>{msg.sender_name}</span>
                          <span className="opacity-75">
                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        {voiceUrl && (
                          <audio
                            controls
                            preload="metadata"
                            src={voiceUrl}
                            className="my-1.5 h-9 w-full min-w-[210px]"
                          />
                        )}
                        {text && <p className="whitespace-pre-wrap leading-relaxed">{text}</p>}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer: Text + Voice Recorder */}
            <form onSubmit={e => void handleSendText(e)} className="border-t border-[#E2E5E1] p-3">
              {recording ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#B42318]">
                    <span className="size-2.5 animate-pulse rounded-full bg-[#D92D20]" />
                    <span>
                      {isFr ? 'Enregistrement vocal…' : 'Recording voice note…'} {formatTimer(recordSeconds)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(true)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E2E5E1] bg-white px-3 text-xs font-bold text-[#4A5A58]"
                    >
                      <Trash2 className="size-3.5" />
                      {isFr ? 'Annuler' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(false)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#006B5E] px-3.5 text-xs font-extrabold text-white"
                    >
                      <Square className="size-3 fill-current" />
                      {isFr ? 'Envoyer vocal' : 'Send Voice Note'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void startVoiceRecording()}
                    title={isFr ? 'Enregistrer une note vocale' : 'Record voice note'}
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#B9DDD7] bg-[#E6F3F1] text-[#006B5E] hover:bg-[#D5ECE7] disabled:opacity-45"
                  >
                    <Mic className="size-4" />
                  </button>
                  <input
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    placeholder={
                      isFr
                        ? 'Écrire à Groundwork Ops (prix, stock, livraison)…'
                        : 'Message Groundwork Ops (pricing, stock, dispatch)…'
                    }
                    className="min-h-[44px] flex-1 rounded-xl border border-[#E2E5E1] bg-white px-3.5 text-sm outline-none focus:border-[#006B5E]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#006B5E] px-4 text-xs font-extrabold text-white hover:bg-[#00574D] disabled:opacity-45"
                  >
                    {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    <span className="hidden sm:inline">{isFr ? 'Envoyer' : 'Send'}</span>
                  </button>
                </div>
              )}
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
