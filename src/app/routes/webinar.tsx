import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Globe,
  Loader2,
  Video,
} from 'lucide-react';
import { GroundworkLogo } from '@/components/ui/GroundworkLogo';
import { useLanguage } from '@/lib/i18n';
import { DEFAULT_WEBINAR_SLUG } from '@/lib/email/webinar-confirmation-html';
import { cn } from '@/lib/utils';

type WebinarLang = 'en' | 'fr';

const COPY = {
  en: {
    badge: 'Live Contractor Session · Free',
    date: 'Tuesday, December 22, 2026',
    duration: '1 Hour · Online (Google Meet)',
    title: 'Grow Your Contracting Business With Clearer Projects',
    subtitle: 'Join fellow contractors for a practical 1-hour conversation on real site challenges, client trust, and organizing builds with Groundwork.',
    step1Title: 'Choose your preferred language',
    step1Hint: 'This sets your registration form language and helps us arrange live French interpretation if needed.',
    continueCta: 'Continue in English',
    changeLang: 'Change language',
    highlights: [
      'Real contractor business challenges & client communication',
      'Organizing stages, documents, and progress updates',
      'Live Q&A and early access to Groundwork tools',
    ],
    formTitle: 'Reserve your seat',
    fullName: 'Full name',
    fullNamePlaceholder: 'e.g. Jean-Paul Kamga',
    email: 'Email address',
    emailPlaceholder: 'you@example.com',
    whatsapp: 'WhatsApp number',
    whatsappHint: 'Optional — for session reminder',
    whatsappPlaceholder: '+237 6XX XXX XXX',
    city: 'City / Region',
    cityPlaceholder: 'e.g. Douala, Yaoundé, Buea',
    company: 'Company or trade',
    companyPlaceholder: 'e.g. General Contractor, Structural, Architecture',
    challenge: 'One challenge you want us to cover',
    challengeHint: 'Optional',
    challengePlaceholder: 'e.g. Managing diaspora client expectations or milestone payments',
    submit: 'Confirm registration',
    submitting: 'Confirming…',
    errName: 'Please enter your full name.',
    errEmail: 'Please enter a valid email address.',
    errGeneric: 'Could not complete registration right now. Please try again.',
    confirmedBadge: 'Seat confirmed',
    confirmedTitle: 'You’re registered for Dec 22!',
    confirmedBody: 'We’ve sent a confirmation email with your session details to',
    confirmedUpdated: 'Your registration details and language preference have been updated for',
    confirmedLangLabel: 'Registered language',
    confirmedLangValue: 'English',
    addCalendar: 'Add to calendar (.ics)',
    shareTitle: 'Know another contractor who should join?',
    copyLink: 'Copy registration link',
    copied: 'Link copied!',
    backHome: 'Explore Groundwork',
  },
  fr: {
    badge: 'Session Entrepreneurs en direct · Gratuit',
    date: 'Mardi 22 décembre 2026',
    duration: '1 Heure · En ligne (Google Meet)',
    title: 'Développez votre activité avec des chantiers mieux structurés',
    subtitle: 'Rejoignez d’autres entrepreneurs pour 1 heure d’échange concret sur les défis du terrain, la confiance client et l’organisation de vos projets sur Groundwork.',
    step1Title: 'Choisissez votre langue préférée',
    step1Hint: 'Votre choix adapte le formulaire et nous aide à prévoir un interprète en français si nécessaire.',
    continueCta: 'Continuer en français',
    changeLang: 'Changer de langue',
    highlights: [
      'Défis réels des entrepreneurs et relation avec les propriétaires',
      'Structuration des étapes, documents et suivis de chantier',
      'Questions-réponses en direct et découverte de Groundwork',
    ],
    formTitle: 'Réservez votre place',
    fullName: 'Nom complet',
    fullNamePlaceholder: 'Ex : Jean-Paul Kamga',
    email: 'Adresse e-mail',
    emailPlaceholder: 'vous@exemple.com',
    whatsapp: 'Numéro WhatsApp',
    whatsappHint: 'Optionnel — pour le rappel avant la session',
    whatsappPlaceholder: '+237 6XX XXX XXX',
    city: 'Ville / Région',
    cityPlaceholder: 'Ex : Douala, Yaoundé, Bafoussam',
    company: 'Entreprise ou corps de métier',
    companyPlaceholder: 'Ex : BTP, Gros œuvre, Architecture',
    challenge: 'Un défi que vous aimeriez aborder',
    challengeHint: 'Optionnel',
    challengePlaceholder: 'Ex : Suivi avec les clients de la diaspora ou paiements par étape',
    submit: 'Confirmer mon inscription',
    submitting: 'Confirmation…',
    errName: 'Veuillez saisir votre nom complet.',
    errEmail: 'Veuillez saisir une adresse e-mail valide.',
    errGeneric: 'Impossible de finaliser l’inscription pour le moment. Veuillez réessayer.',
    confirmedBadge: 'Place confirmée',
    confirmedTitle: 'Vous êtes inscrit(e) pour le 22 décembre !',
    confirmedBody: 'Un e-mail de confirmation avec les détails de la session a été envoyé à',
    confirmedUpdated: 'Vos informations et votre choix de langue ont été mis à jour pour',
    confirmedLangLabel: 'Langue enregistrée',
    confirmedLangValue: 'Français',
    addCalendar: 'Ajouter au calendrier (.ics)',
    shareTitle: 'Vous connaissez un autre entrepreneur intéressé ?',
    copyLink: 'Copier le lien d’inscription',
    copied: 'Lien copié !',
    backHome: 'Découvrir Groundwork',
  },
} as const;

function downloadWebinarIcs(lang: WebinarLang) {
  const title = lang === 'fr'
    ? 'Session en direct Groundwork — Entrepreneurs'
    : 'Groundwork Contractor Live Session';
  const desc = lang === 'fr'
    ? 'Session en ligne de 1 heure avec Groundwork by Jalla. Le lien Google Meet est envoyé par e-mail avant la session.'
    : '1-hour live contractor session with Groundwork by Jalla. Your Google Meet link is sent by email ahead of the session.';
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Groundwork by Jalla//Webinar//EN',
    'BEGIN:VEVENT',
    `UID:${DEFAULT_WEBINAR_SLUG}@tryjalla.com`,
    'DTSTAMP:20261210T120000Z',
    'DTSTART:20261222T160000Z',
    'DTEND:20261222T170000Z',
    `SUMMARY:${title}`,
    `DESCRIPTION:${desc}`,
    'URL:https://www.tryjalla.com/webinar',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'groundwork-contractor-webinar-dec-22.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const inputCls =
  'w-full rounded-xl border border-brand-border-grey bg-white px-3.5 py-2.5 text-base sm:text-sm text-brand-near-black outline-none transition focus:border-brand-green focus:ring-2 focus:ring-brand-green/20 dark:border-[#2c2c2c] dark:bg-[#141414] dark:text-white';

export default function WebinarPage() {
  const [searchParams] = useSearchParams();
  const { setLang: setAppLang } = useLanguage();

  const initialParamLang = searchParams.get('lang')?.toLowerCase();
  const preselected: WebinarLang | null =
    initialParamLang === 'en' || initialParamLang === 'fr' ? initialParamLang : null;

  const [step, setStep] = useState<'language' | 'form' | 'confirmed'>(preselected ? 'form' : 'language');
  const [selectedLang, setSelectedLang] = useState<WebinarLang | null>(preselected);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [city, setCity] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [biggestChallenge, setBiggestChallenge] = useState('');
  const [website, setWebsite] = useState(''); // honeypot

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [copied, setCopied] = useState(false);

  const activeLang: WebinarLang = selectedLang ?? 'en';
  const copy = COPY[activeLang];

  useEffect(() => {
    if (selectedLang) {
      setAppLang(selectedLang);
    }
  }, [selectedLang, setAppLang]);

  function handleSelectLanguage(next: WebinarLang) {
    setSelectedLang(next);
    setAppLang(next);
    setError(null);
  }

  function handleContinueFromLanguage() {
    if (!selectedLang) return;
    setStep('form');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setError(copy.errName);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(copy.errEmail);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/events?action=webinar-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webinarSlug: DEFAULT_WEBINAR_SLUG,
          preferredLang: activeLang,
          fullName: cleanName,
          email: cleanEmail,
          whatsappPhone: whatsappPhone.trim() || undefined,
          city: city.trim() || undefined,
          companyName: companyName.trim() || undefined,
          biggestChallenge: biggestChallenge.trim() || undefined,
          utmSource: searchParams.get('utm_source') || undefined,
          utmMedium: searchParams.get('utm_medium') || undefined,
          utmCampaign: searchParams.get('utm_campaign') || undefined,
          website,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) {
        if (data?.error === 'name_required') setError(copy.errName);
        else if (data?.error === 'invalid_email') setError(copy.errEmail);
        else setError(copy.errGeneric);
        return;
      }
      setAlreadyRegistered(Boolean(data.alreadyRegistered));
      setStep('confirmed');
    } catch {
      setError(copy.errGeneric);
    } finally {
      setSubmitting(false);
    }
  }

  async function copyShareUrl() {
    const shareUrl = `${window.location.origin}/webinar`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable; ignore quietly.
    }
  }

  return (
    <div className="min-h-screen bg-brand-off-white text-brand-near-black dark:bg-[#0e0e0e] dark:text-white">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-brand-border-grey/80 bg-white/90 backdrop-blur dark:border-[#242424] dark:bg-[#121212]/90">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3.5">
          <GroundworkLogo linkTo="/" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-3 py-1 text-xs font-semibold text-brand-green dark:bg-emerald-950/60 dark:text-emerald-300">
            <Calendar className="size-3.5" />
            <span>22 Dec 2026</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 py-8 sm:py-12">
        {/* Step 1: Choose Preferred Language First */}
        {step === 'language' && (
          <section className="rounded-3xl border border-brand-border-grey bg-white p-6 shadow-sm sm:p-8 dark:border-[#242424] dark:bg-[#161616]">
            <div className="mb-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-brand-green dark:text-emerald-400">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-3 py-1 dark:bg-emerald-950/60">
                <Video className="size-3.5" />
                Contractor Live Session · Session Entrepreneurs
              </span>
              <span className="inline-flex items-center gap-1 text-brand-mid-grey">
                <Clock className="size-3.5" /> Dec 22, 2026 · 1h
              </span>
            </div>

            <div className="mb-6">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Choose your preferred language
              </h1>
              <p className="mt-1 text-lg font-medium text-brand-mid-grey">
                Choisissez votre langue préférée
              </p>
              <p className="mt-3 text-sm text-brand-mid-grey">
                Select English or Français to register — this also helps us plan live interpretation for the session.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Preferred webinar language">
              {([
                {
                  id: 'en' as const,
                  title: 'English',
                  desc: 'Register and join in English',
                  tag: 'EN',
                },
                {
                  id: 'fr' as const,
                  title: 'Français',
                  desc: 'S’inscrire et participer en français',
                  tag: 'FR',
                },
              ]).map(opt => {
                const active = selectedLang === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectLanguage(opt.id)}
                    className={cn(
                      'flex flex-col items-start rounded-2xl border-2 p-5 text-left transition-all',
                      active
                        ? 'border-brand-green bg-brand-green/[0.06] ring-2 ring-brand-green/20 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-brand-border-grey bg-white hover:border-brand-green/50 dark:border-[#2a2a2a] dark:bg-[#1a1a1a]',
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-off-white px-2.5 py-1 text-xs font-bold text-brand-near-black dark:bg-[#262626] dark:text-white">
                        <Globe className="size-3.5 text-brand-green dark:text-emerald-400" />
                        {opt.tag}
                      </span>
                      <span
                        className={cn(
                          'flex size-5 items-center justify-center rounded-full border',
                          active
                            ? 'border-brand-green bg-brand-green text-white'
                            : 'border-brand-border-grey dark:border-[#3a3a3a]',
                        )}
                      >
                        {active && <Check className="size-3" />}
                      </span>
                    </div>
                    <span className="mt-3 text-lg font-bold">{opt.title}</span>
                    <span className="mt-1 text-xs text-brand-mid-grey">{opt.desc}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!selectedLang}
              onClick={handleContinueFromLanguage}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-green/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>
                {selectedLang === 'fr'
                  ? COPY.fr.continueCta
                  : selectedLang === 'en'
                    ? COPY.en.continueCta
                    : 'Continue / Continuer'}
              </span>
              <ArrowRight className="size-4" />
            </button>
          </section>
        )}

        {/* Step 2: Registration Form in Chosen Language */}
        {step === 'form' && (
          <section className="rounded-3xl border border-brand-border-grey bg-white p-6 shadow-sm sm:p-8 dark:border-[#242424] dark:bg-[#161616]">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep('language')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white"
              >
                <ArrowLeft className="size-3.5" />
                {copy.changeLang} ({activeLang.toUpperCase()})
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-green/10 px-3 py-1 text-xs font-semibold text-brand-green dark:bg-emerald-950/60 dark:text-emerald-300">
                {copy.badge}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{copy.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-brand-mid-grey">{copy.subtitle}</p>

            {/* Glanceable Event Strip */}
            <div className="mt-5 grid gap-2.5 rounded-2xl border border-brand-border-grey/80 bg-brand-off-white/70 p-4 text-xs sm:grid-cols-2 dark:border-[#262626] dark:bg-[#121212]">
              <div className="flex items-center gap-2 font-semibold">
                <Calendar className="size-4 shrink-0 text-brand-green dark:text-emerald-400" />
                <span>{copy.date}</span>
              </div>
              <div className="flex items-center gap-2 font-semibold">
                <Clock className="size-4 shrink-0 text-brand-green dark:text-emerald-400" />
                <span>{copy.duration}</span>
              </div>
              <ul className="space-y-1.5 pt-1 text-brand-mid-grey sm:col-span-2">
                {copy.highlights.map(item => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-brand-green dark:text-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              {/* Hidden honeypot for spam bots */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="webinar-website">Website</label>
                <input
                  id="webinar-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={e => setWebsite(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="webinar-name" className="mb-1 block text-xs font-semibold">
                    {copy.fullName} <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="webinar-name"
                    type="text"
                    required
                    maxLength={120}
                    autoComplete="name"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder={copy.fullNamePlaceholder}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="webinar-email" className="mb-1 block text-xs font-semibold">
                    {copy.email} <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="webinar-email"
                    type="email"
                    required
                    maxLength={200}
                    autoComplete="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder={copy.emailPlaceholder}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="webinar-whatsapp" className="mb-1 flex items-center justify-between text-xs font-semibold">
                    <span>{copy.whatsapp}</span>
                    <span className="font-normal text-[11px] text-brand-mid-grey">{copy.whatsappHint}</span>
                  </label>
                  <input
                    id="webinar-whatsapp"
                    type="tel"
                    maxLength={40}
                    autoComplete="tel"
                    value={whatsappPhone}
                    onChange={e => setWhatsappPhone(e.target.value)}
                    placeholder={copy.whatsappPlaceholder}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="webinar-city" className="mb-1 block text-xs font-semibold">
                    {copy.city}
                  </label>
                  <input
                    id="webinar-city"
                    type="text"
                    maxLength={100}
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder={copy.cityPlaceholder}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="webinar-company" className="mb-1 block text-xs font-semibold">
                  {copy.company}
                </label>
                <input
                  id="webinar-company"
                  type="text"
                  maxLength={120}
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  placeholder={copy.companyPlaceholder}
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="webinar-challenge" className="mb-1 flex items-center justify-between text-xs font-semibold">
                  <span>{copy.challenge}</span>
                  <span className="font-normal text-[11px] text-brand-mid-grey">{copy.challengeHint}</span>
                </label>
                <textarea
                  id="webinar-challenge"
                  rows={2}
                  maxLength={600}
                  value={biggestChallenge}
                  onChange={e => setBiggestChallenge(e.target.value)}
                  placeholder={copy.challengePlaceholder}
                  className={inputCls}
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-green/90 disabled:opacity-50"
              >
                {submitting && <Loader2 className="size-4 animate-spin" />}
                <span>{submitting ? copy.submitting : copy.submit}</span>
              </button>
            </form>
          </section>
        )}

        {/* Step 3: Confirmation Screen */}
        {step === 'confirmed' && (
          <section className="rounded-3xl border border-brand-border-grey bg-white p-6 text-center shadow-sm sm:p-10 dark:border-[#242424] dark:bg-[#161616]">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-green/10 text-brand-green dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="size-7" />
            </div>
            <p className="mt-4 text-xs font-bold uppercase tracking-wider text-brand-green dark:text-emerald-400">
              {copy.confirmedBadge}
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{copy.confirmedTitle}</h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-brand-mid-grey">
              {alreadyRegistered ? copy.confirmedUpdated : copy.confirmedBody}{' '}
              <strong className="text-brand-near-black dark:text-white">{email.trim().toLowerCase()}</strong>.
            </p>

            <div className="mx-auto mt-6 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-brand-border-grey bg-brand-off-white px-4 py-3 text-xs dark:border-[#2a2a2a] dark:bg-[#121212]">
              <span className="font-semibold">{copy.date}</span>
              <span className="text-brand-mid-grey">·</span>
              <span>
                {copy.confirmedLangLabel}:{' '}
                <strong className="text-brand-green dark:text-emerald-400">{copy.confirmedLangValue}</strong>
              </span>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => downloadWebinarIcs(activeLang)}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-green/90"
              >
                <Download className="size-4" />
                {copy.addCalendar}
              </button>
              <button
                type="button"
                onClick={() => void copyShareUrl()}
                className="inline-flex items-center gap-2 rounded-xl border border-brand-border-grey bg-white px-4 py-2.5 text-sm font-semibold hover:bg-brand-off-white dark:border-[#2c2c2c] dark:bg-[#1a1a1a] dark:hover:bg-[#242424]"
              >
                {copied ? <Check className="size-4 text-brand-green" /> : <Copy className="size-4" />}
                {copied ? copy.copied : copy.copyLink}
              </button>
            </div>

            <p className="mt-6 text-xs text-brand-mid-grey">
              {copy.shareTitle}{' '}
              <a href="/contractor-signup" className="font-semibold text-brand-green underline dark:text-emerald-400">
                {copy.backHome}
              </a>
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
