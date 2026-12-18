import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Eye, ImagePlus, Loader2, Mail, RotateCcw, Send, Trash2, X } from 'lucide-react';
import type { AdminUser } from '@/lib/supabase/admin-users';
import type { Lang } from '@/lib/i18n/types';
import {
  AdminMessageUsersError,
  sendAdminUsersMessage,
  uploadBroadcastFlyer,
  type AdminMessageUsersResult,
} from '@/lib/supabase/admin-message-users';
import { adminBroadcastHtml } from '@/lib/email/admin-broadcast-html';
import {
  isEmailedWithinHours,
  isJoinedWithinDays,
  matchesRoleFilter,
  parseEmailExclusionList,
  userLanguageOf,
  type LanguageFilter,
  type RoleFilter,
} from '@/lib/admin/user-directory-filter';

interface Props {
  open: boolean;
  recipients: AdminUser[];
  onClose: () => void;
  onSent: (result: AdminMessageUsersResult) => void;
}

const ACTION_PRESETS = [
  { path: '/projects/new', labelEn: 'Start or activate a project', labelFr: 'Créer ou activer un projet' },
  { path: '/dashboard', labelEn: 'Open dashboard', labelFr: 'Ouvrir le tableau de bord' },
  { path: '/work/partner', labelEn: 'Apply to Partner Network', labelFr: 'Rejoindre le réseau partenaire' },
] as const;

const STARTER_TEMPLATES = {
  nudge_en: {
    lang: 'en' as Lang,
    subject: 'Ready to start your first project on Groundwork?',
    message:
      'You signed up on Groundwork by Jalla, and your workspace is ready whenever you are.\n\n'
      + 'Did you know you can upload your building plan or Bill of Quantities, track every construction stage with photo proof, and keep all receipts in one place — for free?\n\n'
      + 'Click below to set up your first project in just a few minutes. If you need any help getting started, simply reply or reach out to our team.',
    actionLabel: 'Activate your project',
    actionPath: '/projects/new',
  },
  nudge_fr: {
    lang: 'fr' as Lang,
    subject: 'Prêt(e) à activer votre premier projet sur Groundwork ?',
    message:
      'Vous avez créé votre compte sur Groundwork by Jalla, et votre espace est prêt.\n\n'
      + 'Saviez-vous que vous pouvez importer votre plan ou devis estimatif, suivre chaque étape du chantier avec des preuves photo et centraliser tous vos reçus — gratuitement ?\n\n'
      + 'Cliquez ci-dessous pour lancer ou activer votre projet en quelques minutes. Notre équipe reste disponible si vous avez besoin d’accompagnement.',
    actionLabel: 'Activer mon projet',
    actionPath: '/projects/new',
  },
} as const;

function friendlyError(err: unknown): string {
  if (err instanceof AdminMessageUsersError) {
    switch (err.code) {
      case 'not_signed_in': return 'Your session expired. Sign in again and retry.';
      case 'forbidden': return 'Only administrators can message users.';
      case 'recipients_required': return 'Select at least one user to message.';
      case 'subject_required': return 'Enter an email subject before sending.';
      case 'message_required': return 'Write your message before sending.';
      case 'invalid_action_url': return 'Button link must start with "/" (e.g. /projects/new) or "https://".';
      case 'invalid_image_url': return 'Flyer image URL must start with "https://".';
      case 'no_valid_recipients': return 'None of the selected accounts have a valid email address.';
      default: return 'Could not send emails right now. Please retry.';
    }
  }
  return 'Could not send emails right now. Please retry.';
}

export function AdminMessageUsersModal({ open, recipients, onClose, onSent }: Props) {
  const [lang, setLang] = useState<Lang>('en');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeActionLink, setIncludeActionLink] = useState(true);
  const [actionLabel, setActionLabel] = useState('Activate your project');
  const [actionPath, setActionPath] = useState('/projects/new');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingFlyer, setUploadingFlyer] = useState(false);
  const flyerInputRef = useRef<HTMLInputElement>(null);
  const [enrollLifecycleFlow, setEnrollLifecycleFlow] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [excludeWithProjects, setExcludeWithProjects] = useState(false);
  const [excludeRecent7d, setExcludeRecent7d] = useState(false);
  const [excludeEmailed24h, setExcludeEmailed24h] = useState(false);
  const [showExcludeEmailsBox, setShowExcludeEmailsBox] = useState(false);
  const [excludeEmailsText, setExcludeEmailsText] = useState('');
  const [onlyUserIds, setOnlyUserIds] = useState<Set<string> | null>(null);
  const [resultTab, setResultTab] = useState<'failed' | 'sent'>('failed');
  const [copiedKind, setCopiedKind] = useState<'sent' | 'failed' | null>(null);
  const [recipientLangFilter, setRecipientLangFilter] = useState<LanguageFilter>('all');
  const [recipientRoleFilter, setRecipientRoleFilter] = useState<Extract<RoleFilter, 'all' | 'client' | 'contractor'>>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AdminMessageUsersResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setResult(null);
    setShowPreview(false);
    setExcludeWithProjects(false);
    setExcludeRecent7d(false);
    setExcludeEmailed24h(false);
    setEnrollLifecycleFlow(false);
    setImageUrl('');
    setUploadingFlyer(false);
    setShowExcludeEmailsBox(false);
    setExcludeEmailsText('');
    setOnlyUserIds(null);
    setResultTab('failed');
    setCopiedKind(null);
    setRecipientLangFilter('all');
    setRecipientRoleFilter('all');
    if (recipients.length > 0) {
      const allFrench = recipients.every(u => userLanguageOf(u) === 'fr');
      const allEnglish = recipients.every(u => userLanguageOf(u) === 'en');
      if (allFrench) {
        setLang('fr');
        setActionLabel(prev => (prev === 'Activate your project' ? 'Activer mon projet' : prev));
      } else if (allEnglish) {
        setLang('en');
        setActionLabel(prev => (prev === 'Activer mon projet' ? 'Activate your project' : prev));
      }
    }
  }, [open, recipients]);

  const excludedEmailsSet = useMemo(
    () => parseEmailExclusionList(excludeEmailsText),
    [excludeEmailsText],
  );

  const baseRecipients = useMemo(() => {
    return recipients.filter(u => {
      if (onlyUserIds && !onlyUserIds.has(u.id)) return false;
      if (excludeWithProjects && u.projectCount > 0) return false;
      if (excludeRecent7d && isJoinedWithinDays(u.createdAt, 7)) return false;
      if (excludeEmailed24h && isEmailedWithinHours(u.lastEmailedAt, 24)) return false;
      if (excludedEmailsSet.size > 0 && excludedEmailsSet.has(u.email.trim().toLowerCase())) return false;
      return true;
    });
  }, [recipients, onlyUserIds, excludeWithProjects, excludeRecent7d, excludeEmailed24h, excludedEmailsSet]);

  const roleCountsInModal = useMemo(() => ({
    all: baseRecipients.filter(u => recipientLangFilter === 'all' || userLanguageOf(u) === recipientLangFilter).length,
    client: baseRecipients.filter(u => matchesRoleFilter(u, 'client') && (recipientLangFilter === 'all' || userLanguageOf(u) === recipientLangFilter)).length,
    contractor: baseRecipients.filter(u => matchesRoleFilter(u, 'contractor') && (recipientLangFilter === 'all' || userLanguageOf(u) === recipientLangFilter)).length,
  }), [baseRecipients, recipientLangFilter]);

  const langCountsInModal = useMemo(() => ({
    all: baseRecipients.filter(u => recipientRoleFilter === 'all' || matchesRoleFilter(u, recipientRoleFilter)).length,
    en: baseRecipients.filter(u => userLanguageOf(u) === 'en' && (recipientRoleFilter === 'all' || matchesRoleFilter(u, recipientRoleFilter))).length,
    fr: baseRecipients.filter(u => userLanguageOf(u) === 'fr' && (recipientRoleFilter === 'all' || matchesRoleFilter(u, recipientRoleFilter))).length,
  }), [baseRecipients, recipientRoleFilter]);

  const activeRecipients = useMemo(() => {
    return baseRecipients.filter(u => {
      if (recipientLangFilter !== 'all' && userLanguageOf(u) !== recipientLangFilter) return false;
      if (recipientRoleFilter !== 'all' && !matchesRoleFilter(u, recipientRoleFilter)) return false;
      return true;
    });
  }, [baseRecipients, recipientLangFilter, recipientRoleFilter]);

  const scopedBeforeExcludes = useMemo(() => {
    return recipients.filter(u => {
      if (recipientLangFilter !== 'all' && userLanguageOf(u) !== recipientLangFilter) return false;
      if (recipientRoleFilter !== 'all' && !matchesRoleFilter(u, recipientRoleFilter)) return false;
      return true;
    });
  }, [recipients, recipientLangFilter, recipientRoleFilter]);

  const scopedWithProjectsCount = useMemo(
    () => scopedBeforeExcludes.filter(u => u.projectCount > 0).length,
    [scopedBeforeExcludes],
  );
  const scopedRecent7dCount = useMemo(
    () => scopedBeforeExcludes.filter(u => isJoinedWithinDays(u.createdAt, 7)).length,
    [scopedBeforeExcludes],
  );
  const scopedEmailed24hCount = useMemo(
    () => scopedBeforeExcludes.filter(u => isEmailedWithinHours(u.lastEmailedAt, 24)).length,
    [scopedBeforeExcludes],
  );
  const excludedByEmailListCount = useMemo(() => {
    if (excludedEmailsSet.size === 0) return 0;
    return scopedBeforeExcludes.filter(u => excludedEmailsSet.has(u.email.trim().toLowerCase())).length;
  }, [scopedBeforeExcludes, excludedEmailsSet]);

  const withProjectsCount = useMemo(
    () => activeRecipients.filter(u => u.projectCount > 0).length,
    [activeRecipients],
  );
  const frenchCount = useMemo(
    () => activeRecipients.filter(u => userLanguageOf(u) === 'fr').length,
    [activeRecipients],
  );
  const englishCount = activeRecipients.length - frenchCount;
  const mismatchedLangCount = lang === 'en' ? frenchCount : englishCount;
  const matchedLangCount = lang === 'en' ? englishCount : frenchCount;
  const withoutProjectsCount = activeRecipients.length - withProjectsCount;

  const sampleRecipient = activeRecipients[0];
  const previewHtml = useMemo(() => {
    if (!showPreview) return '';
    return adminBroadcastHtml({
      recipientName: sampleRecipient?.fullName || 'Sample User',
      body: message.trim() || (lang === 'fr' ? 'Votre message apparaîtra ici…' : 'Your message will appear here…'),
      lang,
      actionLabel: includeActionLink ? actionLabel : null,
      actionPath: includeActionLink ? actionPath : null,
      imageUrl: imageUrl.trim() || null,
      imageAlt: subject.trim() || null,
    });
  }, [showPreview, sampleRecipient, message, lang, includeActionLink, actionLabel, actionPath, imageUrl, subject]);

  if (!open) return null;

  function applyTemplate(key: keyof typeof STARTER_TEMPLATES) {
    const tpl = STARTER_TEMPLATES[key];
    setLang(tpl.lang);
    if (recipientLangFilter !== 'all') setRecipientLangFilter(tpl.lang);
    setSubject(tpl.subject);
    setMessage(tpl.message);
    setIncludeActionLink(true);
    setActionLabel(tpl.actionLabel);
    setActionPath(tpl.actionPath);
    setError(null);
  }

  function clearDraft() {
    setSubject('');
    setMessage('');
    setImageUrl('');
    setError(null);
  }

  async function handleFlyerFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFlyer(true);
    setError(null);
    try {
      const url = await uploadBroadcastFlyer(file);
      setImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload flyer image.');
    } finally {
      setUploadingFlyer(false);
    }
  }

  function switchLang(next: Lang) {
    setLang(next);
    if (recipientLangFilter !== 'all') setRecipientLangFilter(next);
    if (actionLabel === 'Activate your project' && next === 'fr') {
      setActionLabel('Activer mon projet');
    } else if (actionLabel === 'Activer mon projet' && next === 'en') {
      setActionLabel('Activate your project');
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (busy || activeRecipients.length === 0) return;

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 2) {
      setError('Enter an email subject before sending.');
      return;
    }
    if (cleanMessage.length < 2) {
      setError('Write your message before sending.');
      return;
    }

    const confirmed = window.confirm(
      `Send "${cleanSubject}" to ${activeRecipients.length} user${activeRecipients.length === 1 ? '' : 's'} now?`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await sendAdminUsersMessage({
        userIds: activeRecipients.map(u => u.id),
        subject: cleanSubject,
        message: cleanMessage,
        lang,
        includeActionLink,
        actionLabel: includeActionLink ? actionLabel.trim() : undefined,
        actionPath: includeActionLink ? actionPath.trim() : undefined,
        imageUrl: imageUrl.trim() || null,
        enrollLifecycleFlow,
      });
      setResult(res);
      setResultTab(res.failed > 0 ? 'failed' : 'sent');
      onSent(res);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-message-users-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-brand-border-grey bg-white shadow-xl dark:border-[#2c2c2c] dark:bg-[#1a1a1a]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-brand-border-grey bg-brand-off-white px-6 py-4 dark:border-[#2c2c2c] dark:bg-[#141414]">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-green text-white">
              <Mail className="size-4" />
            </span>
            <div>
              <h2 id="admin-message-users-title" className="text-base font-bold text-brand-near-black dark:text-white">
                Message Selected Users
              </h2>
              <p className="text-xs text-brand-mid-grey">
                Sending branded Groundwork email to{' '}
                <strong className="text-brand-near-black dark:text-white">{activeRecipients.length}</strong>{' '}
                user{activeRecipients.length === 1 ? '' : 's'}
                {englishCount > 0 && ` · ${englishCount} EN`}
                {frenchCount > 0 && ` · ${frenchCount} FR`}
                {withoutProjectsCount > 0 && ` · ${withoutProjectsCount} without projects`}
                {withProjectsCount > 0 && ` · ${withProjectsCount} with projects`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-lg text-brand-mid-grey hover:bg-white hover:text-brand-near-black disabled:opacity-40 dark:hover:bg-[#262626] dark:hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSend} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* Recipient preview & safety filters */}
          <div className="rounded-xl border border-brand-border-grey bg-brand-off-white/60 px-3.5 py-2.5 dark:border-[#2c2c2c] dark:bg-[#141414]">
            {/* In-modal audience filters: Role (Homeowners / Contractors) + Language (EN / FR) */}
            <div className="mb-2.5 flex flex-wrap items-center gap-2 border-b border-brand-border-grey/70 pb-2.5 dark:border-[#2c2c2c]">
              <div className="inline-flex rounded-lg border border-brand-border-grey bg-white p-0.5 text-[11px] font-semibold dark:border-[#2c2c2c] dark:bg-[#1e1e1e]" data-modal-role-filter>
                {([
                  { id: 'all', label: `All (${roleCountsInModal.all})` },
                  { id: 'client', label: `Homeowners (${roleCountsInModal.client})` },
                  { id: 'contractor', label: `Contractors (${roleCountsInModal.contractor})` },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRecipientRoleFilter(opt.id)}
                    className={`rounded-md px-2 py-0.5 transition-colors ${
                      recipientRoleFilter === opt.id
                        ? 'bg-brand-green text-white'
                        : 'text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-lg border border-brand-border-grey bg-white p-0.5 text-[11px] font-semibold dark:border-[#2c2c2c] dark:bg-[#1e1e1e]" data-modal-lang-filter>
                {([
                  { id: 'all', label: `All langs (${langCountsInModal.all})` },
                  { id: 'en', label: `English (${langCountsInModal.en})` },
                  { id: 'fr', label: `Français (${langCountsInModal.fr})` },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setRecipientLangFilter(opt.id);
                      if (opt.id === 'en' || opt.id === 'fr') switchLang(opt.id);
                    }}
                    className={`rounded-md px-2 py-0.5 transition-colors ${
                      recipientLangFilter === opt.id
                        ? 'bg-brand-green text-white'
                        : 'text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeRecipients.slice(0, 6).map(u => (
                <span
                  key={u.id}
                  className="inline-flex items-center gap-1 rounded-full border border-brand-border-grey bg-white px-2.5 py-0.5 text-[11px] font-medium text-brand-near-black dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white"
                >
                  <span className="max-w-[160px] truncate">{u.fullName || u.email}</span>
                  <span className="text-[10px] font-bold uppercase text-brand-green dark:text-emerald-400">{userLanguageOf(u)}</span>
                  <span className="text-[10px] text-brand-mid-grey">({u.projectCount})</span>
                </span>
              ))}
              {activeRecipients.length > 6 && (
                <span className="text-xs font-semibold text-brand-mid-grey">
                  +{activeRecipients.length - 6} more
                </span>
              )}
              {activeRecipients.length === 0 && (
                <span className="text-xs text-brand-mid-grey">
                  No users remain after your safety filters.
                </span>
              )}
            </div>

            {(scopedWithProjectsCount > 0 || scopedRecent7dCount > 0 || scopedEmailed24hCount > 0 || mismatchedLangCount > 0 || excludeWithProjects || excludeRecent7d || excludeEmailed24h || recipientLangFilter !== 'all' || onlyUserIds !== null || excludedEmailsSet.size > 0 || showExcludeEmailsBox) && (
              <div className="mt-2.5 space-y-2 border-t border-brand-border-grey/70 pt-2.5 dark:border-[#2c2c2c]">
                {(mismatchedLangCount > 0 || withProjectsCount > 0 || onlyUserIds !== null) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {onlyUserIds !== null && (
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-green dark:text-emerald-300" data-retry-failed-banner>
                        Narrowed to {activeRecipients.length} previously failed recipient{activeRecipients.length === 1 ? '' : 's'}.{' '}
                        <button
                          type="button"
                          onClick={() => setOnlyUserIds(null)}
                          className="underline hover:opacity-80"
                        >
                          Reset
                        </button>
                      </p>
                    )}
                    {mismatchedLangCount > 0 && (
                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300" data-language-mismatch-warning>
                        <AlertTriangle className="size-3.5 shrink-0" />
                        {lang === 'en'
                          ? `${mismatchedLangCount} French-speaking user${mismatchedLangCount === 1 ? ' is' : 's are'} included in this English email.`
                          : `${mismatchedLangCount} English-speaking user${mismatchedLangCount === 1 ? ' is' : 's are'} included in this French email.`}
                      </p>
                    )}
                    {withProjectsCount > 0 && (
                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        {withProjectsCount} recipient{withProjectsCount === 1 ? ' already has' : 's already have'} a project.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {mismatchedLangCount > 0 && recipientLangFilter === 'all' && (
                    <button
                      type="button"
                      data-action="filter-matching-language"
                      onClick={() => setRecipientLangFilter(lang)}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/80"
                    >
                      {lang === 'en'
                        ? `English users only (${matchedLangCount})`
                        : `French users only (${matchedLangCount})`}
                    </button>
                  )}
                  {recipientLangFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setRecipientLangFilter('all')}
                      className="rounded-lg border border-brand-green/40 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-semibold text-brand-green hover:bg-emerald-100/70 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                    >
                      {recipientLangFilter === 'fr' ? 'French users only' : 'English users only'} · Show all languages
                    </button>
                  )}
                  {(scopedWithProjectsCount > 0 || excludeWithProjects) && (
                    <label
                      data-exclude-projects-toggle
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        excludeWithProjects
                          ? 'border-brand-green bg-emerald-50 text-brand-green dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-brand-border-grey bg-white text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:hover:bg-[#262626]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={excludeWithProjects}
                        onChange={e => setExcludeWithProjects(e.target.checked)}
                        className="size-3.5 rounded border-brand-border-grey accent-brand-green"
                      />
                      <span>Exclude users with projects ({scopedWithProjectsCount})</span>
                      {excludeWithProjects && (
                        <span className="rounded bg-brand-green px-1 py-0.5 text-[9px] font-bold uppercase text-white">
                          ON
                        </span>
                      )}
                    </label>
                  )}
                  {(scopedRecent7dCount > 0 || excludeRecent7d) && (
                    <label
                      data-exclude-recent-toggle
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        excludeRecent7d
                          ? 'border-brand-green bg-emerald-50 text-brand-green dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-brand-border-grey bg-white text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:hover:bg-[#262626]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={excludeRecent7d}
                        onChange={e => setExcludeRecent7d(e.target.checked)}
                        className="size-3.5 rounded border-brand-border-grey accent-brand-green"
                      />
                      <span>Exclude joined last 7 days ({scopedRecent7dCount})</span>
                      {excludeRecent7d && (
                        <span className="rounded bg-brand-green px-1 py-0.5 text-[9px] font-bold uppercase text-white">
                          ON
                        </span>
                      )}
                    </label>
                  )}
                  {(scopedEmailed24hCount > 0 || excludeEmailed24h) && (
                    <label
                      data-exclude-emailed-toggle
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        excludeEmailed24h
                          ? 'border-brand-green bg-emerald-50 text-brand-green dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-brand-border-grey bg-white text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:hover:bg-[#262626]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={excludeEmailed24h}
                        onChange={e => setExcludeEmailed24h(e.target.checked)}
                        className="size-3.5 rounded border-brand-border-grey accent-brand-green"
                      />
                      <span>Exclude emailed last 24h ({scopedEmailed24hCount})</span>
                      {excludeEmailed24h && (
                        <span className="rounded bg-brand-green px-1 py-0.5 text-[9px] font-bold uppercase text-white">
                          ON
                        </span>
                      )}
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Optional paste-to-exclude emails box (handy for skipping already-delivered addresses) */}
            <div className="mt-2 border-t border-brand-border-grey/60 pt-2 dark:border-[#2c2c2c]">
              <button
                type="button"
                onClick={() => setShowExcludeEmailsBox(v => !v)}
                className="text-[11px] font-semibold text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white"
              >
                {showExcludeEmailsBox ? 'Hide exclude-by-email list' : 'Exclude specific emails (paste already-sent list)'}
                {excludedByEmailListCount > 0 && (
                  <span className="ml-1.5 rounded bg-brand-green px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {excludedByEmailListCount} excluded
                  </span>
                )}
              </button>
              {showExcludeEmailsBox && (
                <div className="mt-1.5 space-y-1">
                  <textarea
                    rows={2}
                    data-exclude-emails-input
                    value={excludeEmailsText}
                    onChange={e => setExcludeEmailsText(e.target.value)}
                    placeholder="Paste emails to skip (one per line, comma-separated, or pasted from Resend logs)…"
                    className="w-full rounded-lg border border-brand-border-grey bg-white px-2.5 py-1.5 font-mono text-[11px] text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white"
                  />
                  {excludedEmailsSet.size > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-brand-mid-grey">
                      <span>
                        Detected {excludedEmailsSet.size} email{excludedEmailsSet.size === 1 ? '' : 's'} · skipping{' '}
                        <strong className="text-brand-near-black dark:text-white">{excludedByEmailListCount}</strong> in this list
                      </span>
                      <button
                        type="button"
                        onClick={() => setExcludeEmailsText('')}
                        className="font-semibold underline hover:text-brand-near-black dark:hover:text-white"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Starter templates + Language */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-brand-mid-grey">
                Quick fill:
              </span>
              <button
                type="button"
                onClick={() => applyTemplate('nudge_en')}
                className="rounded-lg border border-brand-border-grey bg-white px-2.5 py-1 text-xs font-medium text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:hover:bg-[#262626]"
              >
                Activation Nudge (EN)
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('nudge_fr')}
                className="rounded-lg border border-brand-border-grey bg-white px-2.5 py-1 text-xs font-medium text-brand-near-black hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:hover:bg-[#262626]"
              >
                Relance projet (FR)
              </button>
              {(subject || message) && (
                <button
                  type="button"
                  onClick={clearDraft}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-brand-border-grey bg-brand-off-white p-0.5 text-xs font-semibold dark:border-[#2c2c2c] dark:bg-[#141414]">
              {(['en', 'fr'] as const).map(code => (
                <button
                  key={code}
                  type="button"
                  onClick={() => switchLang(code)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    lang === code
                      ? 'bg-brand-green text-white'
                      : 'text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'English' : 'Français'}
                </button>
              ))}
            </div>
          </div>

          {/* Subject */}
          <div>
            <label htmlFor="admin-msg-subject" className="mb-1 block text-xs font-semibold text-brand-near-black dark:text-white">
              Email Subject
            </label>
            <input
              id="admin-msg-subject"
              type="text"
              maxLength={160}
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder={lang === 'fr' ? 'Ex: Prêt(e) à activer votre projet ?' : 'e.g. Ready to activate your project?'}
              className="w-full rounded-xl border border-brand-border-grey bg-white px-3.5 py-2 text-sm text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white dark:placeholder:text-brand-mid-grey"
              required
            />
          </div>

          {/* Message Body */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="admin-msg-body" className="text-xs font-semibold text-brand-near-black dark:text-white">
                Message
              </label>
              <span className="text-[11px] text-brand-mid-grey">
                Greeting ({lang === 'fr' ? 'Bonjour Prénom,' : 'Hi FirstName,'}) is added automatically · optional{' '}
                <code className="rounded bg-brand-off-white px-1 py-0.5 dark:bg-[#282828] dark:text-zinc-200">{'{{name}}'}</code>
              </span>
            </div>
            <textarea
              id="admin-msg-body"
              rows={6}
              maxLength={8000}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder={
                lang === 'fr'
                  ? 'Écrivez votre message ici. Séparez les paragraphes par une ligne vide…'
                  : 'Type your message here. Separate paragraphs with a blank line…'
              }
              className="w-full rounded-xl border border-brand-border-grey bg-white px-3.5 py-2.5 text-sm leading-relaxed text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white dark:placeholder:text-brand-mid-grey"
              required
            />
          </div>

          {/* Optional Flyer / Banner Image */}
          <div className="rounded-xl border border-brand-border-grey bg-brand-off-white/40 p-3.5 dark:border-[#2c2c2c] dark:bg-[#141414]" data-broadcast-flyer-box>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-brand-near-black dark:text-white">
                  Flyer / Banner Image (optional)
                </p>
                <p className="text-[11px] text-brand-mid-grey">
                  Appears at the top of the email and links to your CTA button when enabled (PNG, JPG, WebP · max 4 MB).
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={flyerInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFlyerFileChange}
                  className="hidden"
                  data-flyer-file-input
                />
                <button
                  type="button"
                  disabled={uploadingFlyer || busy}
                  onClick={() => flyerInputRef.current?.click()}
                  data-action="upload-flyer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border-grey bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-near-black hover:border-brand-green disabled:opacity-50 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white"
                >
                  {uploadingFlyer ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5 text-brand-green" />}
                  {uploadingFlyer ? 'Uploading…' : imageUrl ? 'Replace flyer' : 'Upload flyer'}
                </button>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    data-action="remove-flyer"
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-border-grey bg-white px-2 py-1.5 text-xs font-medium text-brand-mid-grey hover:text-red-600 dark:border-[#2c2c2c] dark:bg-[#1e1e1e]"
                  >
                    <Trash2 className="size-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
            {imageUrl && (
              <div className="mt-2.5 flex items-center gap-3 rounded-lg border border-brand-border-grey bg-white p-2 dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
                <img
                  src={imageUrl}
                  alt="Attached broadcast flyer"
                  className="h-16 w-16 shrink-0 rounded-md object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-brand-green dark:text-emerald-400">
                    Flyer attached and ready to send
                  </p>
                  <p className="truncate font-mono text-[10px] text-brand-mid-grey">{imageUrl}</p>
                </div>
              </div>
            )}
          </div>

          {/* Optional Action Link */}
          <div className="rounded-xl border border-brand-border-grey bg-brand-off-white/40 p-3.5 dark:border-[#2c2c2c] dark:bg-[#141414]">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand-near-black dark:text-white">
              <input
                type="checkbox"
                checked={includeActionLink}
                onChange={e => setIncludeActionLink(e.target.checked)}
                className="size-4 rounded border-brand-border-grey accent-brand-green"
              />
              Include call-to-action button (links straight to Groundwork)
            </label>

            {includeActionLink && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-msg-cta-label" className="mb-1 block text-[11px] font-medium text-brand-mid-grey">
                    Button Text
                  </label>
                  <input
                    id="admin-msg-cta-label"
                    type="text"
                    maxLength={80}
                    value={actionLabel}
                    onChange={e => setActionLabel(e.target.value)}
                    placeholder={lang === 'fr' ? 'Activer mon projet' : 'Activate your project'}
                    className="w-full rounded-lg border border-brand-border-grey bg-white px-3 py-1.5 text-xs text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="admin-msg-cta-path" className="mb-1 block text-[11px] font-medium text-brand-mid-grey">
                    Destination Link
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="admin-msg-cta-path"
                      type="text"
                      maxLength={300}
                      value={actionPath}
                      onChange={e => setActionPath(e.target.value)}
                      placeholder="/projects/new"
                      className="w-full rounded-lg border border-brand-border-grey bg-white px-3 py-1.5 font-mono text-xs text-brand-near-black outline-none focus:ring-2 focus:ring-brand-green/25 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white"
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {ACTION_PRESETS.map(p => (
                      <button
                        key={p.path}
                        type="button"
                        onClick={() => {
                          setActionPath(p.path);
                          setActionLabel(lang === 'fr' ? p.labelFr : p.labelEn);
                        }}
                        className="rounded border border-brand-border-grey bg-white px-1.5 py-0.5 font-mono text-[10px] text-brand-mid-grey hover:text-brand-near-black dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:hover:text-white"
                      >
                        {p.path}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Optional 7-day automated follow-up enrollment for pre-launch / inactive users */}
          <div className="rounded-xl border border-brand-border-grey bg-brand-off-white/40 p-3.5 dark:border-[#2c2c2c] dark:bg-[#141414]" data-lifecycle-enroll-box>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-brand-near-black dark:text-white">
              <input
                type="checkbox"
                checked={enrollLifecycleFlow}
                onChange={e => setEnrollLifecycleFlow(e.target.checked)}
                data-action="toggle-enroll-lifecycle"
                className="mt-0.5 size-4 shrink-0 rounded border-brand-border-grey accent-brand-green"
              />
              <span>
                <span className="font-semibold">
                  Start 7-day follow-up flow for eligible recipients
                </span>
                <span className="mt-0.5 block text-[11px] text-brand-mid-grey">
                  Enrolls pre-launch or inactive users who receive this email into their stage-matched 7-day sequence starting in 24h (no duplicate Day-0 email; skips already-connected users and staff).
                </span>
              </span>
            </label>
          </div>

          {/* Preview toggle */}
          <div>
            <button
              type="button"
              onClick={() => setShowPreview(v => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-green hover:underline dark:text-emerald-400"
            >
              <Eye className="size-3.5" />
              {showPreview ? 'Hide email preview' : 'Preview branded email'}
            </button>
            {showPreview && (
              <div className="mt-2 overflow-hidden rounded-xl border border-brand-border-grey bg-[#f5f5f5] dark:border-[#2c2c2c]">
                <iframe
                  title="Email preview"
                  srcDoc={previewHtml}
                  sandbox=""
                  className="h-80 w-full border-0 bg-[#f5f5f5]"
                />
              </div>
            )}
          </div>

          {/* Error or Result */}
          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </p>
          )}

          {result && (
            <div
              role="status"
              data-broadcast-result
              className={`space-y-2.5 rounded-xl border px-3.5 py-3 text-xs ${
                result.failed === 0
                  ? 'border-state-complete/30 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="size-4 shrink-0" />
                  Sent to {result.sent} user{result.sent === 1 ? '' : 's'}
                  {result.failed > 0 ? ` · ${result.failed} failed` : ''}
                  {result.skipped > 0 ? ` · ${result.skipped} skipped` : ''}
                  {result.lifecycleEnrolled > 0 ? ` · ${result.lifecycleEnrolled} enrolled in 7-day flow` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {result.sentRecipients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(result.sentRecipients.map(r => r.email).join('\n'));
                        setCopiedKind('sent');
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-current/25 px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <Copy className="size-3" />
                      {copiedKind === 'sent' ? 'Copied sent!' : `Copy sent (${result.sentRecipients.length})`}
                    </button>
                  )}
                  {result.failedRecipients.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(result.failedRecipients.map(r => r.email).join('\n'));
                          setCopiedKind('failed');
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-current/25 px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <Copy className="size-3" />
                        {copiedKind === 'failed' ? 'Copied failed!' : `Copy failed (${result.failedRecipients.length})`}
                      </button>
                      <button
                        type="button"
                        data-action="keep-failed-only"
                        onClick={() => {
                          setOnlyUserIds(new Set(result.failedRecipients.map(r => r.id)));
                          setResult(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-brand-green px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-brand-green/90"
                      >
                        <RotateCcw className="size-3" />
                        Keep failed only ({result.failedRecipients.length})
                      </button>
                    </>
                  )}
                </div>
              </div>

              {result.quotaExceeded && (
                <p className="rounded-lg border border-amber-400/50 bg-amber-100/70 px-2.5 py-2 text-[11px] font-medium dark:border-amber-700/60 dark:bg-amber-950/70">
                  <strong>Resend daily email quota reached.</strong> Upgrade your Resend plan (or wait for the daily reset), then click <strong>Keep failed only</strong> to send strictly to the {result.failed} remaining users.
                </p>
              )}

              {(result.sentRecipients.length > 0 || result.failedRecipients.length > 0 || result.failures.length > 0) && (
                <div className="space-y-1.5">
                  <div className="flex gap-1.5 text-[11px] font-semibold">
                    {result.failed > 0 && (
                      <button
                        type="button"
                        onClick={() => setResultTab('failed')}
                        className={`rounded-md px-2 py-0.5 ${
                          resultTab === 'failed'
                            ? 'bg-amber-900/15 dark:bg-amber-200/20'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        Failed ({result.failedRecipients.length || result.failures.length})
                      </button>
                    )}
                    {result.sentRecipients.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setResultTab('sent')}
                        className={`rounded-md px-2 py-0.5 ${
                          resultTab === 'sent'
                            ? 'bg-emerald-900/15 dark:bg-emerald-200/20'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        Delivered ({result.sentRecipients.length})
                      </button>
                    )}
                  </div>

                  {resultTab === 'sent' && result.sentRecipients.length > 0 ? (
                    <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-[11px]">
                      {result.sentRecipients.map((r, i) => (
                        <li key={`${r.id}-${i}`}>
                          <span className="font-mono">{r.email}</span>
                          {r.fullName ? ` (${r.fullName})` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-[11px]">
                      {(result.failedRecipients.length > 0 ? result.failedRecipients : result.failures).map((f, i) => (
                        <li key={`${f.email}-${i}`}>
                          <span className="font-mono">{f.email}</span> — {f.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 border-t border-brand-border-grey pt-4 dark:border-[#2c2c2c]">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-xl border border-brand-border-grey bg-white px-4 py-2 text-xs font-semibold text-brand-near-black hover:bg-brand-off-white disabled:opacity-40 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:text-white dark:hover:bg-[#262626]"
            >
              {result ? 'Done' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy || activeRecipients.length === 0 || !subject.trim() || !message.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-green px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-green/90 disabled:opacity-40"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              {busy
                ? `Sending to ${activeRecipients.length}…`
                : `Send to ${activeRecipients.length} user${activeRecipients.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
