import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  Loader2,
  MailCheck,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { DEFAULT_WEBINAR_SLUG } from '@/lib/email/webinar-confirmation-html';
import { WEBINAR_REMINDER_SLOTS } from '@/lib/email/webinar-reminder-html';
import {
  parseWebinarRegistrationsCsv,
  summarizeWebinarDeliveries,
  type WebinarReminderDeliveryRow,
} from '@/lib/admin/webinar-csv-import';
import { ConfirmDelete } from '@/components/ui/ConfirmDelete';
import { cn } from '@/lib/utils';

interface WebinarRegistration {
  id: string;
  webinar_slug: string;
  preferred_lang: 'en' | 'fr';
  full_name: string;
  email: string;
  whatsapp_phone: string | null;
  company_name: string | null;
  city: string | null;
  specialty: string | null;
  biggest_challenge: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  confirmation_email_sent_at: string | null;
  created_at: string;
}

const SHARE_LINKS = [
  { id: 'direct', label: 'Direct link', query: '' },
  { id: 'whatsapp', label: 'WhatsApp invite', query: '?utm_source=whatsapp&utm_campaign=dec22_webinar' },
  { id: 'email', label: 'Email promo', query: '?utm_source=email&utm_campaign=dec22_webinar' },
  { id: 'social', label: 'Social / Video ad', query: '?utm_source=social&utm_campaign=dec22_webinar' },
] as const;

function csvEscape(value: string | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function downloadRegistrationsCsv(rows: WebinarRegistration[]) {
  const headers = [
    'Name',
    'Role',
    'Language',
    'Phone / WhatsApp',
    'Email',
    'City / Location',
    'Source',
    'Confirmation Sent',
    'Registered At',
  ];
  const lines = [
    headers.join(','),
    ...rows.map(r =>
      [
        r.full_name,
        r.specialty ?? r.company_name ?? '',
        r.preferred_lang.toUpperCase(),
        r.whatsapp_phone ?? '',
        r.email,
        r.city ?? '',
        r.utm_source ?? 'direct',
        r.confirmation_email_sent_at ? 'Yes' : 'No',
        r.created_at,
      ]
        .map(csvEscape)
        .join(','),
    ),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${DEFAULT_WEBINAR_SLUG}-registrations.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AdminWebinar() {
  const [rows, setRows] = useState<WebinarRegistration[]>([]);
  const [deliveries, setDeliveries] = useState<WebinarReminderDeliveryRow[]>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [deliveryQuery, setDeliveryQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [langFilter, setLangFilter] = useState<'all' | 'en' | 'fr'>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [target, setTarget] = useState<WebinarRegistration | null>(null);
  const [busy, setBusy] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [regRes, delRes] = await Promise.all([
      supabase
        .from('webinar_registrations')
        .select('*')
        .eq('webinar_slug', DEFAULT_WEBINAR_SLUG)
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('webinar_reminder_deliveries')
        .select('id, campaign_day, audience, email, lang, provider_message_id, sent_at')
        .eq('webinar_slug', DEFAULT_WEBINAR_SLUG)
        .order('sent_at', { ascending: false })
        .limit(2000),
    ]);
    if (regRes.error) {
      setError(
        regRes.error.code === '42P01' || regRes.error.code === 'PGRST205'
          ? 'Run migration 20261210000200_webinar_registrations.sql in Supabase SQL Editor first.'
          : regRes.error.message,
      );
      return;
    }
    setRows((regRes.data ?? []) as WebinarRegistration[]);
    if (!delRes.error) {
      setDeliveries((delRes.data ?? []) as WebinarReminderDeliveryRow[]);
    }
  }, []);

  useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  const counts = useMemo(() => {
    const total = rows.length;
    const en = rows.filter(r => r.preferred_lang === 'en').length;
    const fr = rows.filter(r => r.preferred_lang === 'fr').length;
    const enPct = total > 0 ? Math.round((en / total) * 100) : 0;
    const frPct = total > 0 ? Math.round((fr / total) * 100) : 0;
    const confirmed = rows.filter(r => Boolean(r.confirmation_email_sent_at)).length;
    return { total, en, fr, enPct, frPct, confirmed };
  }, [rows]);

  const deliverySummary = useMemo(
    () => summarizeWebinarDeliveries(WEBINAR_REMINDER_SLOTS, deliveries),
    [deliveries],
  );

  const matchingDeliveries = useMemo(() => {
    const q = deliveryQuery.trim().toLowerCase();
    if (!selectedDay && !q) return [];
    return deliveries.filter(d => {
      if (selectedDay && d.campaign_day !== selectedDay) return false;
      if (q && !d.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [deliveries, selectedDay, deliveryQuery]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(r => {
      if (langFilter !== 'all' && r.preferred_lang !== langFilter) return false;
      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.city ?? '').toLowerCase().includes(q) ||
        (r.specialty ?? '').toLowerCase().includes(q) ||
        (r.company_name ?? '').toLowerCase().includes(q) ||
        (r.whatsapp_phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [rows, langFilter, query]);

  async function copyShareLink(id: string, suffix: string) {
    const url = `${window.location.origin}/webinar${suffix}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore if clipboard blocked.
    }
  }

  async function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setImportNotice(null);
    try {
      const raw = await file.text();
      const parsed = parseWebinarRegistrationsCsv(raw);
      if (parsed.rows.length === 0) {
        setImportNotice({
          kind: 'err',
          text: 'No valid email addresses found in that CSV. Export responses from Google Forms (⋮ → Download responses .csv) and try again.',
        });
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setImportNotice({ kind: 'err', text: 'Your admin session expired. Please sign in again.' });
        return;
      }

      const res = await fetch('/api/events?action=admin-webinar-import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          webinarSlug: DEFAULT_WEBINAR_SLUG,
          source: 'google_form',
          rows: parsed.rows,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        inserted?: number;
        updated?: number;
        skipped?: number;
        failed?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Import failed.');
      }

      const parts = [
        `${json.inserted ?? 0} added`,
        `${json.updated ?? 0} updated`,
      ];
      if (parsed.duplicatesCollapsed > 0) {
        parts.push(`${parsed.duplicatesCollapsed} duplicate form rows merged`);
      }
      const totalSkipped = (json.skipped ?? 0) + parsed.skippedInvalid;
      if (totalSkipped > 0) {
        parts.push(`${totalSkipped} invalid skipped`);
      }
      setImportNotice({
        kind: 'ok',
        text: `Google Form CSV synced (${parts.join(' · ')}). These registrants are now on the automated Registered reminder & countdown track.`,
      });
      await load();
    } catch (err) {
      setImportNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not import CSV.',
      });
    } finally {
      setImporting(false);
    }
  }

  async function confirmDelete() {
    if (!target) return;
    setBusy(true);
    setDelError(null);
    try {
      const { error: err } = await supabase
        .from('webinar_registrations')
        .delete()
        .eq('id', target.id);
      if (err) throw err;
      setRows(prev => prev.filter(r => r.id !== target.id));
      setTarget(null);
    } catch (err) {
      setDelError(err instanceof Error ? err.message : 'Could not delete registration.');
    } finally {
      setBusy(false);
    }
  }

  const interpreterRecommendation =
    counts.fr === 0
      ? 'No French registrations yet — English-only session for now.'
      : counts.fr >= 5 || counts.frPct >= 20
        ? `French interpreter recommended (${counts.fr} French registrants · ${counts.frPct}% of total).`
        : `${counts.fr} French registrant${counts.fr === 1 ? '' : 's'} so far (${counts.frPct}%) — monitor before booking an interpreter.`;

  return (
    <div className="p-6 sm:p-8">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-2.5 py-0.5 text-xs font-semibold text-brand-green">
            <Video className="size-3.5" />
            Dec 22, 2026 Contractor Webinar
          </div>
          <h1 className="text-2xl font-bold text-brand-near-black dark:text-white">
            Webinar Registrations
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-brand-mid-grey">
            Live English vs. French registration counts to guide French interpreter planning, plus instant CSV export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={e => void handleCsvFileChange(e)}
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-green/40 bg-brand-green/[0.08] px-3.5 py-2 text-sm font-semibold text-brand-green hover:bg-brand-green/15 disabled:opacity-50"
          >
            {importing ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {importing ? 'Importing…' : 'Import Google Form CSV'}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border-grey bg-white px-3 py-2 text-sm font-semibold text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1a1a1a] dark:text-white"
          >
            <RefreshCw className="size-4" />
            Refresh
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => downloadRegistrationsCsv(filtered)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-green px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-green/90 disabled:opacity-40"
          >
            <Download className="size-4" />
            Export CSV ({filtered.length})
          </button>
        </div>
      </header>

      {importNotice && (
        <div
          className={cn(
            'mb-5 rounded-2xl border px-4 py-3 text-sm font-medium',
            importNotice.kind === 'ok'
              ? 'border-brand-green/30 bg-brand-green/[0.08] text-brand-near-black dark:border-emerald-700/40 dark:bg-emerald-950/30 dark:text-emerald-100'
              : 'border-red-300 bg-red-50 text-red-800 dark:border-red-800/50 dark:bg-red-950/40 dark:text-red-200',
          )}
        >
          {importNotice.text}
        </div>
      )}

      {/* KPI Strip: Total / EN / FR / Emails Sent */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2a2a2a] dark:bg-[#161616]">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-mid-grey">
            <Users className="size-3.5" /> Total Registered
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{counts.total}</p>
        </div>
        <div className="rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2a2a2a] dark:bg-[#161616]">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-mid-grey">
            <Globe className="size-3.5 text-brand-green" /> English (EN)
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums">
            {counts.en}{' '}
            <span className="text-sm font-medium text-brand-mid-grey">({counts.enPct}%)</span>
          </p>
        </div>
        <div className="rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2a2a2a] dark:bg-[#161616]">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-mid-grey">
            <Globe className="size-3.5 text-blue-600" /> Français (FR)
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums">
            {counts.fr}{' '}
            <span className="text-sm font-medium text-brand-mid-grey">({counts.frPct}%)</span>
          </p>
        </div>
        <div className="rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2a2a2a] dark:bg-[#161616]">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-mid-grey">
            <MailCheck className="size-3.5 text-brand-green" /> Confirmed by Email
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{counts.confirmed}</p>
        </div>
      </div>

      {/* French Interpreter Planning Banner */}
      <div className="mb-5 rounded-2xl border border-brand-green/25 bg-brand-green/[0.06] px-4 py-3 text-sm text-brand-near-black dark:border-emerald-700/40 dark:bg-emerald-950/30 dark:text-emerald-100">
        <strong>Interpreter planning:</strong> {interpreterRecommendation}
      </div>

      {/* Automated Reminder Deliveries Counter Card (Dec 14–21) */}
      <div className="mb-5 rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2a2a2a] dark:bg-[#161616]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-mid-grey">
              <Send className="size-3.5 text-brand-green" /> Automated Reminder Deliveries (Dec 14 – Dec 21 · 9:00 AM WAT)
            </p>
            <p className="mt-0.5 text-xs text-brand-mid-grey">
              Click any date or search an email to verify who received the Registered reminder vs. Unregistered contractor invite.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-brand-mid-grey" />
            <input
              type="search"
              value={deliveryQuery}
              onChange={e => setDeliveryQuery(e.target.value)}
              placeholder="Verify an email (e.g. ruth@…)"
              className="w-full rounded-xl border border-brand-border-grey bg-brand-off-white py-1.5 pl-8 pr-3 text-xs text-brand-near-black placeholder:text-brand-mid-grey focus:border-brand-green focus:outline-none dark:border-[#2e2e2e] dark:bg-[#1e1e1e] dark:text-white"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {deliverySummary.map(day => {
            const active = selectedDay === day.day;
            return (
              <button
                key={day.day}
                type="button"
                onClick={() => setSelectedDay(prev => (prev === day.day ? null : day.day))}
                className={cn(
                  'rounded-xl border p-2.5 text-left transition-colors',
                  active
                    ? 'border-brand-green bg-brand-green/[0.08] dark:bg-emerald-950/40'
                    : 'border-brand-border-grey bg-brand-off-white/60 hover:border-brand-green/50 dark:border-[#2a2a2a] dark:bg-[#1b1b1b]',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-brand-near-black dark:text-white">
                    {day.label}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                      day.status === 'sent'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                        : day.status === 'scheduled'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
                          : 'bg-neutral-200/70 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400',
                    )}
                  >
                    {day.status === 'sent' ? 'Sent' : day.status === 'scheduled' ? 'Queued' : 'None'}
                  </span>
                </div>
                <p className="mt-1 text-lg font-bold tabular-nums text-brand-near-black dark:text-white">
                  {day.total}
                </p>
                <p className="text-[11px] text-brand-mid-grey">
                  {day.registered} reg · {day.unregistered} unreg
                </p>
              </button>
            );
          })}
        </div>

        {(selectedDay || deliveryQuery.trim().length > 0) && (
          <div className="mt-3 rounded-xl border border-brand-border-grey bg-brand-off-white/50 p-3 dark:border-[#2a2a2a] dark:bg-[#141414]">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-brand-near-black dark:text-white">
                {selectedDay ? `${selectedDay} deliveries` : 'Matching deliveries'} ({matchingDeliveries.length})
              </span>
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-xs font-semibold text-brand-green hover:underline"
                >
                  Clear date
                </button>
              )}
            </div>
            {matchingDeliveries.length === 0 ? (
              <p className="text-xs text-brand-mid-grey">
                No automated reminder deliveries match that filter yet.
              </p>
            ) : (
              <div className="max-h-52 space-y-1 overflow-y-auto pr-1 text-xs">
                {matchingDeliveries.slice(0, 100).map(item => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 dark:bg-[#1c1c1c]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-brand-near-black dark:text-white">
                        {item.email}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          item.audience === 'registered'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
                        )}
                      >
                        {item.audience === 'registered' ? 'Registered' : 'Unregistered'}
                      </span>
                      <span className="uppercase text-[10px] font-semibold text-brand-mid-grey">
                        {item.lang}
                      </span>
                    </div>
                    <span className="text-[11px] tabular-nums text-brand-mid-grey">
                      {item.campaign_day} ·{' '}
                      {new Date(item.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
                {matchingDeliveries.length > 100 && (
                  <p className="pt-1 text-[11px] text-brand-mid-grey">
                    Showing first 100 of {matchingDeliveries.length} — type an email above to narrow down.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Promo Share Links Bar */}
      <div className="mb-5 rounded-2xl border border-brand-border-grey bg-white p-4 dark:border-[#2a2a2a] dark:bg-[#161616]">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-mid-grey">
          Bilingual Registration Links (EN / FR Language Picker First)
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {SHARE_LINKS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => void copyShareLink(item.id, item.query)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border-grey bg-brand-off-white px-3 py-1.5 text-xs font-semibold text-brand-near-black hover:border-brand-green dark:border-[#2e2e2e] dark:bg-[#1e1e1e] dark:text-white"
            >
              {copiedId === item.id ? (
                <Check className="size-3.5 text-brand-green" />
              ) : (
                <Copy className="size-3.5 text-brand-mid-grey" />
              )}
              <span>{copiedId === item.id ? 'Copied!' : item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          {([
            { id: 'all' as const, label: `All · ${counts.total}` },
            { id: 'en' as const, label: `English · ${counts.en}` },
            { id: 'fr' as const, label: `Français · ${counts.fr}` },
          ]).map(chip => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setLangFilter(chip.id)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                langFilter === chip.id
                  ? 'border-brand-green bg-brand-green text-white'
                  : 'border-brand-border-grey bg-white text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#181818] dark:text-white',
              )}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-brand-mid-grey" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search name, email, city, WhatsApp…"
            aria-label="Search webinar registrations"
            className="w-full rounded-xl border border-brand-border-grey bg-white py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#181818] dark:text-white"
          />
        </div>
      </div>

      {loading ? (
        <p className="flex items-center gap-2 py-10 text-sm text-brand-mid-grey">
          <Loader2 className="size-4 animate-spin" /> Loading registrations…
        </p>
      ) : error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl border border-brand-border-grey bg-white py-12 text-center text-sm text-brand-mid-grey dark:border-[#2a2a2a] dark:bg-[#161616]">
          {rows.length === 0
            ? 'No registrations yet. Share /webinar to start collecting English & French sign-ups.'
            : 'No registrations match your filter.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-brand-border-grey bg-white dark:border-[#2a2a2a] dark:bg-[#161616]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border-grey text-xs uppercase text-brand-mid-grey dark:border-[#2a2a2a]">
              <tr>
                <th className="p-3">Registrant</th>
                <th className="p-3">Role</th>
                <th className="p-3">Lang</th>
                <th className="p-3">Phone / WhatsApp &amp; City</th>
                <th className="p-3">Source</th>
                <th className="p-3">Registered</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => (
                <tr key={r.id} className="border-t border-brand-border-grey/80 align-top dark:border-[#242424]">
                  <td className="p-3">
                    <p className="font-semibold text-brand-near-black dark:text-white">{r.full_name}</p>
                    <p className="text-xs text-brand-mid-grey">{r.email}</p>
                  </td>
                  <td className="p-3 text-xs font-medium text-brand-near-black dark:text-white">
                    {r.specialty || r.company_name || '—'}
                  </td>
                  <td className="p-3">
                    <span
                      className={cn(
                        'inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase',
                        r.preferred_lang === 'fr'
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'bg-emerald-50 text-brand-green dark:bg-emerald-950/50 dark:text-emerald-300',
                      )}
                    >
                      {r.preferred_lang}
                    </span>
                  </td>
                  <td className="p-3 text-xs">
                    <p>{r.whatsapp_phone || '—'}</p>
                    <p className="text-brand-mid-grey">{r.city || '—'}</p>
                  </td>
                  <td className="p-3 text-xs text-brand-mid-grey">
                    {r.utm_source || 'direct'}
                  </td>
                  <td className="p-3 text-xs text-brand-mid-grey whitespace-nowrap">
                    {new Date(r.created_at).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      type="button"
                      aria-label={`Remove ${r.full_name}`}
                      onClick={() => {
                        setDelError(null);
                        setTarget(r);
                      }}
                      className="rounded-lg p-1.5 text-brand-mid-grey hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDelete
        open={Boolean(target)}
        subject={target ? `${target.full_name} (${target.email})` : ''}
        busy={busy}
        error={delError}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}
