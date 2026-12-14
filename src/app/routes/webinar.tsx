import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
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
} from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { DEFAULT_WEBINAR_MEET_URL, DEFAULT_WEBINAR_SLUG } from '@/lib/email/webinar-confirmation-html';
import { WebinarCountdown } from '@/components/webinar/WebinarCountdown';
import { cn } from '@/lib/utils';

type WebinarLang = 'en' | 'fr';

const ROLE_OPTIONS = [
  { value: 'Contractor', labelEn: 'Contractor', labelFr: 'Entrepreneur' },
  { value: 'Builder', labelEn: 'Builder', labelFr: 'Constructeur' },
  { value: 'Project Manager', labelEn: 'Project Manager', labelFr: 'Chef de projet' },
  { value: 'Other', labelEn: 'Other', labelFr: 'Autre' },
] as const;

type RoleOption = (typeof ROLE_OPTIONS)[number]['value'];

const COPY = {
  en: {
    livePillDesktop: 'Live Session · Dec 22',
    livePillMobile: 'Dec 22 · Free',
    kicker: 'Contractor Live Webinar · Free',
    dateChip: 'Tue, Dec 22, 2026',
    durationChip: '8:00 – 9:00 PM WAT · Google Meet',
    langChip: 'English & Français',
    title: 'The Diaspora Market: How to Get Noticed, Chosen and Trusted.',
    subtitle:
      'Learn how to manage projects smarter, protect your business and keep clients confident with Groundwork by Jalla.',
    step1Pill: 'Step 1 of 2 · Language',
    step1Free: 'Free Registration',
    step1Title: 'Choose your preferred language',
    step1SubBi: 'Choisissez votre langue préférée',
    step1Hint:
      'Select English or Français to continue — this also helps us plan live French interpretation for the session.',
    continueCta: 'Continue in English',
    step1Foot: 'Takes 20 seconds · Instant email confirmation with session details.',
    step2Pill: 'Step 2 of 2',
    changeLang: 'Change language',
    formTitle: 'Register to attend',
    formHint: 'Enter your details below to reserve your seat for Tuesday, Dec 22 (8:00 – 9:00 PM WAT).',
    fullName: 'Full name',
    fullNamePlaceholder: 'e.g. Jean-Paul Kamga',
    phone: 'Phone / WhatsApp',
    phoneFull: 'Phone number / WhatsApp number',
    phonePlaceholder: '+237 6XX XXX XXX',
    email: 'Email address',
    emailPlaceholder: 'you@example.com',
    city: 'City / Location',
    cityPlaceholder: 'e.g. Douala, Yaoundé',
    role: 'Your role',
    rolePlaceholder: 'Select your role',
    roleOther: 'Specify your role',
    roleOtherPlaceholder: 'e.g. Architect, Site Engineer, Quantity Surveyor',
    submit: 'Register to attend',
    submitting: 'Registering…',
    formFoot: 'Instant confirmation email · Google Meet link delivered ahead of the session.',
    errName: 'Please enter your full name.',
    errPhone: 'Please enter your phone or WhatsApp number.',
    errEmail: 'Please enter a valid email address.',
    errCity: 'Please enter your city or location.',
    errRole: 'Please select your role.',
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
    backToSite: 'Back to tryjalla.com',
    footerLeft: 'Groundwork by Jalla · Live Contractor Session',
    privacy: 'Privacy',
  },
  fr: {
    livePillDesktop: 'Session en direct · 22 déc.',
    livePillMobile: '22 déc. · Gratuit',
    kicker: 'Webinaire Entrepreneurs · Gratuit',
    dateChip: 'Mar. 22 déc. 2026',
    durationChip: '20h00 – 21h00 WAT · Google Meet',
    langChip: 'English & Français',
    title: 'Le marché de la diaspora : comment se faire remarquer, choisir et inspirer confiance.',
    subtitle:
      'Apprenez à gérer vos projets plus intelligemment, protéger votre activité et rassurer vos clients avec Groundwork par Jalla.',
    step1Pill: 'Étape 1 sur 2 · Langue',
    step1Free: 'Inscription gratuite',
    step1Title: 'Choisissez votre langue préférée',
    step1SubBi: 'Choose your preferred language',
    step1Hint:
      'Sélectionnez English ou Français pour continuer — cela nous aide aussi à prévoir un interprète en français si nécessaire.',
    continueCta: 'Continuer en français',
    step1Foot: '20 secondes · E-mail de confirmation immédiat avec les détails de la session.',
    step2Pill: 'Étape 2 sur 2',
    changeLang: 'Changer de langue',
    formTitle: 'S’inscrire pour participer',
    formHint: 'Renseignez vos coordonnées ci-dessous pour réserver votre place le mardi 22 décembre (20h00 – 21h00 WAT).',
    fullName: 'Nom complet',
    fullNamePlaceholder: 'Ex : Jean-Paul Kamga',
    phone: 'Téléphone / WhatsApp',
    phoneFull: 'Numéro de téléphone / WhatsApp',
    phonePlaceholder: '+237 6XX XXX XXX',
    email: 'Adresse e-mail',
    emailPlaceholder: 'vous@exemple.com',
    city: 'Ville / Localisation',
    cityPlaceholder: 'Ex : Douala, Yaoundé',
    role: 'Votre rôle',
    rolePlaceholder: 'Sélectionnez votre rôle',
    roleOther: 'Précisez votre rôle',
    roleOtherPlaceholder: 'Ex : Architecte, Ingénieur génie civil, Métreur',
    submit: 'S’inscrire pour participer',
    submitting: 'Inscription…',
    formFoot: 'Confirmation immédiate par e-mail · Lien Google Meet envoyé avant la session.',
    errName: 'Veuillez saisir votre nom complet.',
    errPhone: 'Veuillez saisir votre numéro de téléphone ou WhatsApp.',
    errEmail: 'Veuillez saisir une adresse e-mail valide.',
    errCity: 'Veuillez saisir votre ville ou localisation.',
    errRole: 'Veuillez sélectionner votre rôle.',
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
    backToSite: 'Retour sur tryjalla.com',
    footerLeft: 'Groundwork par Jalla · Session Entrepreneurs',
    privacy: 'Confidentialité',
  },
} as const;

function downloadWebinarIcs(lang: WebinarLang) {
  const title = lang === 'fr'
    ? 'Le marché de la diaspora : comment se faire remarquer, choisir et inspirer confiance — Groundwork'
    : 'The Diaspora Market: How to Get Noticed, Chosen and Trusted — Groundwork';
  const desc = lang === 'fr'
    ? `Session en ligne de 1 heure avec Groundwork by Jalla. Rejoindre sur Google Meet : ${DEFAULT_WEBINAR_MEET_URL}`
    : `1-hour live contractor session with Groundwork by Jalla. Join on Google Meet: ${DEFAULT_WEBINAR_MEET_URL}`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Groundwork by Jalla//Webinar//EN',
    'BEGIN:VEVENT',
    `UID:${DEFAULT_WEBINAR_SLUG}@tryjalla.com`,
    'DTSTAMP:20261214T120000Z',
    'DTSTART:20261222T190000Z',
    'DTEND:20261222T200000Z',
    `SUMMARY:${title}`,
    `LOCATION:${DEFAULT_WEBINAR_MEET_URL}`,
    `DESCRIPTION:${desc}`,
    `URL:${DEFAULT_WEBINAR_MEET_URL}`,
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
  'w-full h-12 rounded-xl border-[1.5px] border-[#DCDAD3] bg-white px-4 text-base sm:text-[14.5px] text-[#122D2B] placeholder:text-[#8B9794] outline-none transition focus:border-[#006B5E] focus:bg-[#FCFEFD] focus:ring-2 focus:ring-[#006B5E]/15 dark:border-[#2c3331] dark:bg-[#171c1b] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-emerald-500';

export default function WebinarPage() {
  const [searchParams] = useSearchParams();
  const { setLang: setAppLang } = useLanguage();

  const initialParamLang = searchParams.get('lang')?.toLowerCase();
  const preselected: WebinarLang | null =
    initialParamLang === 'en' || initialParamLang === 'fr' ? initialParamLang : null;

  const [step, setStep] = useState<'language' | 'form' | 'confirmed'>(preselected ? 'form' : 'language');
  const [selectedLang, setSelectedLang] = useState<WebinarLang | null>(preselected);

  const [fullName, setFullName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [role, setRole] = useState<RoleOption | ''>('');
  const [roleOther, setRoleOther] = useState('');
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
    const cleanPhone = whatsappPhone.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanCity = city.trim();
    const cleanRole =
      role === 'Other' && roleOther.trim()
        ? `Other: ${roleOther.trim()}`
        : role;

    if (cleanName.length < 2) {
      setError(copy.errName);
      return;
    }
    if (cleanPhone.replace(/[^\d]/g, '').length < 6) {
      setError(copy.errPhone);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(copy.errEmail);
      return;
    }
    if (cleanCity.length < 2) {
      setError(copy.errCity);
      return;
    }
    if (!cleanRole) {
      setError(copy.errRole);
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
          whatsappPhone: cleanPhone,
          email: cleanEmail,
          city: cleanCity,
          specialty: cleanRole,
          utmSource: searchParams.get('utm_source') || undefined,
          utmMedium: searchParams.get('utm_medium') || undefined,
          utmCampaign: searchParams.get('utm_campaign') || undefined,
          website,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok) {
        if (data?.error === 'name_required') setError(copy.errName);
        else if (data?.error === 'phone_required') setError(copy.errPhone);
        else if (data?.error === 'invalid_email') setError(copy.errEmail);
        else if (data?.error === 'city_required') setError(copy.errCity);
        else if (data?.error === 'role_required') setError(copy.errRole);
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
    <div className="grid min-h-screen grid-cols-1 bg-[#F6F5F2] text-[#122D2B] lg:grid-cols-[1.04fr_0.96fr] lg:bg-white dark:bg-[#0c100f] dark:text-white dark:lg:bg-[#0f1312]">
      {/* Left Split Hero (Full-Bleed Banner on Mobile) */}
      <section className="relative flex min-h-[330px] flex-col justify-between overflow-hidden bg-[#0F2422] px-5 py-5 sm:px-8 sm:py-7 lg:min-h-screen lg:px-12 lg:py-10">
        <img
          src="/images/webinar-contractors-hero.jpg"
          alt="Construction professionals reviewing building plans on site"
          className="absolute inset-0 size-full object-cover object-[50%_22%] lg:object-[52%_28%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,27,25,0.56) 0%, rgba(11,27,25,0.08) 34%, rgba(11,27,25,0.18) 54%, rgba(11,27,25,0.86) 78%, rgba(10,24,22,0.97) 100%)',
          }}
        />

        {/* Hero Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-[#0F2422]/75 px-3 py-1.5 text-white backdrop-blur-md transition hover:bg-[#0F2422]/90 sm:px-3.5 sm:py-2"
          >
            <span className="flex size-5 items-center justify-center rounded-[7px] bg-[#006B5E] text-xs font-extrabold text-white sm:size-6 sm:text-[13px]">
              G
            </span>
            <span className="text-[13px] font-extrabold tracking-tight sm:text-sm">Groundwork</span>
            <span className="hidden text-[11px] font-medium text-white/75 sm:inline">by Jalla</span>
          </Link>

          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#006B5E]/90 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-white sm:px-3.5 sm:text-[11.5px]">
            <span className="size-1.5 rounded-full bg-emerald-300 shadow-[0_0_0_3px_rgba(110,231,183,0.28)]" />
            <span className="sm:hidden">{copy.livePillMobile}</span>
            <span className="hidden sm:inline">{copy.livePillDesktop}</span>
          </span>
        </div>

        {/* Hero Bottom Editorial Copy */}
        <div className="relative z-10 mt-20 max-w-xl pb-2 lg:mt-0 lg:pb-1">
          <p className="hidden text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#7CE0CE] lg:mb-2.5 lg:block">
            {copy.kicker}
          </p>
          <h1 className="text-[25px] font-extrabold leading-[1.1] tracking-[-0.03em] text-white sm:text-3xl lg:text-[40px]">
            {copy.title}
          </h1>
          <p className="mt-2.5 text-[13px] leading-relaxed text-white/90 sm:text-sm lg:mt-3.5 lg:text-[15.5px]">
            {copy.subtitle}
          </p>

          {/* Desktop Glass Metadata Chips */}
          <div className="mt-5 hidden flex-wrap gap-2.5 lg:flex">
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <Calendar className="size-4 text-[#7CE0CE]" />
              {copy.dateChip}
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <Clock className="size-4 text-[#7CE0CE]" />
              {copy.durationChip}
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <Globe className="size-4 text-[#7CE0CE]" />
              {copy.langChip}
            </span>
          </div>
        </div>
      </section>

      {/* Right Interactive Registration Panel (Frameless Architectural Column on Desktop) */}
      <main className="relative z-20 -mt-4 flex flex-col justify-between px-4 pb-10 sm:px-6 lg:mt-0 lg:min-h-screen lg:border-l lg:border-[#ECEAE4] lg:bg-white lg:px-14 lg:py-9 xl:px-20 dark:lg:border-[#1e2422] dark:lg:bg-[#0f1312]">
        {/* Desktop Top Navigation Bar */}
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5E6E6B] transition hover:text-[#122D2B] dark:text-zinc-400 dark:hover:text-white"
          >
            <ArrowLeft className="size-4" />
            {copy.backToSite}
          </Link>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#E2E5E2] bg-[#F7F8F7] px-3.5 py-1.5 text-xs font-bold text-[#122D2B] dark:border-[#27302d] dark:bg-[#171c1b] dark:text-zinc-200">
            <Calendar className="size-3.5 text-[#006B5E] dark:text-emerald-400" />
            {copy.dateChip} · {copy.step1Free}
          </span>
        </div>

        {/* Main Form Container: Rounded Sheet on Mobile, Frameless Spacious Column on Desktop */}
        <div className="mx-auto w-full max-w-[540px] max-lg:rounded-[22px] max-lg:border max-lg:border-[#E4E2DC] max-lg:bg-white max-lg:p-5 max-lg:shadow-[0_18px_44px_rgba(18,45,43,0.08)] sm:max-lg:p-8 max-lg:dark:border-[#242928] max-lg:dark:bg-[#151918] lg:my-auto lg:py-8">
          {/* Live Countdown Timer (Steps 1 & 2) */}
          {step !== 'confirmed' && (
            <WebinarCountdown lang={activeLang} size="md" className="mb-7" />
          )}

          {/* Step 1: Preferred Language Picker */}
          {step === 'language' && (
            <div>
              <div className="mb-4 flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-full bg-[#E7F5F2] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#006B5E] dark:bg-emerald-950/70 dark:text-emerald-300">
                  {copy.step1Pill}
                </span>
                <span className="text-xs font-semibold text-[#6B7B78] lg:hidden dark:text-zinc-400">
                  {copy.step1Free}
                </span>
              </div>

              {/* Mobile Event Chips */}
              <div className="mb-4 flex flex-wrap gap-2 lg:hidden">
                <span className="rounded-lg bg-[#F2F5F4] px-2.5 py-1 text-[11px] font-bold text-[#122D2B] dark:bg-[#1e2423] dark:text-zinc-200">
                  {copy.dateChip}
                </span>
                <span className="rounded-lg bg-[#F2F5F4] px-2.5 py-1 text-[11px] font-bold text-[#122D2B] dark:bg-[#1e2423] dark:text-zinc-200">
                  {copy.durationChip}
                </span>
              </div>

              <h2 className="text-[24px] font-extrabold tracking-tight text-[#122D2B] sm:text-[28px] lg:text-[32px] lg:leading-[1.15] dark:text-white">
                {copy.step1Title}
              </h2>
              <p className="mt-1.5 text-base font-semibold text-[#5F6E6B] lg:text-[17px] dark:text-zinc-400">
                {copy.step1SubBi}
              </p>
              <p className="mt-3 text-[13.5px] leading-relaxed text-[#637370] lg:text-[14.5px] dark:text-zinc-400">
                {copy.step1Hint}
              </p>

              <div
                className="mt-7 grid grid-cols-1 gap-3.5 sm:grid-cols-2"
                role="radiogroup"
                aria-label="Preferred webinar language"
              >
                {([
                  {
                    id: 'en' as const,
                    tag: 'EN',
                    title: 'English',
                    desc: 'Register and attend in English',
                  },
                  {
                    id: 'fr' as const,
                    tag: 'FR',
                    title: 'Français',
                    desc: 'S’inscrire et participer en français',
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
                          ? 'border-[#006B5E] bg-[#F1FAF8] ring-4 ring-[#006B5E]/10 dark:border-emerald-500 dark:bg-emerald-950/35'
                          : 'border-[#E2E5E2] bg-white hover:border-[#006B5E]/60 dark:border-[#2a312f] dark:bg-[#171c1b] dark:hover:border-emerald-500/60',
                      )}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span
                          className={cn(
                            'rounded-lg px-2.5 py-1 text-xs font-extrabold tracking-wider',
                            active
                              ? 'bg-[#D9EFEA] text-[#006B5E] dark:bg-emerald-900/70 dark:text-emerald-300'
                              : 'bg-[#F2F1ED] text-[#122D2B] dark:bg-[#242b29] dark:text-zinc-200',
                          )}
                        >
                          {opt.tag}
                        </span>
                        <span
                          className={cn(
                            'flex size-5 items-center justify-center rounded-full border-2',
                            active
                              ? 'border-[#006B5E] bg-[#006B5E] text-white'
                              : 'border-[#D1D5D3] dark:border-zinc-600',
                          )}
                        >
                          {active && <Check className="size-3 stroke-[3]" />}
                        </span>
                      </div>
                      <span className="mt-4 text-[19px] font-extrabold text-[#122D2B] dark:text-white">
                        {opt.title}
                      </span>
                      <span className="mt-1.5 text-[13px] leading-snug text-[#5E6E6B] dark:text-zinc-400">
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!selectedLang}
                onClick={handleContinueFromLanguage}
                className="mt-7 inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#006B5E] px-6 text-[15px] font-bold text-white shadow-[0_8px_22px_rgba(0,107,94,0.26)] transition hover:bg-[#00584D] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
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

              <p className="mt-4 text-center text-xs text-[#6B7B78] dark:text-zinc-400">
                {copy.step1Foot}
              </p>
            </div>
          )}

          {/* Step 2: 5 Required Registration Fields */}
          {step === 'form' && (
            <div>
              <div className="mb-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStep('language')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C6B68] hover:text-[#122D2B] dark:text-zinc-400 dark:hover:text-white"
                >
                  <ArrowLeft className="size-3.5" />
                  {copy.changeLang} ({activeLang.toUpperCase()})
                </button>
                <span className="inline-flex items-center rounded-full bg-[#E7F5F2] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#006B5E] dark:bg-emerald-950/70 dark:text-emerald-300">
                  {copy.step2Pill}
                </span>
              </div>

              {/* Mobile Event Chips */}
              <div className="mb-3.5 flex flex-wrap gap-2 lg:hidden">
                <span className="rounded-lg bg-[#F2F5F4] px-2.5 py-1 text-[11px] font-bold text-[#122D2B] dark:bg-[#1e2423] dark:text-zinc-200">
                  {copy.dateChip}
                </span>
                <span className="rounded-lg bg-[#F2F5F4] px-2.5 py-1 text-[11px] font-bold text-[#122D2B] dark:bg-[#1e2423] dark:text-zinc-200">
                  {copy.durationChip}
                </span>
              </div>

              <h2 className="text-[24px] font-extrabold tracking-tight text-[#122D2B] sm:text-[28px] lg:text-[32px] lg:leading-[1.15] dark:text-white">
                {copy.formTitle}
              </h2>
              <p className="mt-1.5 text-[13.5px] text-[#637370] lg:text-[14.5px] dark:text-zinc-400">
                {copy.formHint}
              </p>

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

                <div>
                  <label htmlFor="webinar-name" className="mb-1.5 block text-xs font-bold text-[#1D3432] dark:text-zinc-200">
                    {copy.fullName} <span className="text-red-600">*</span>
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

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="webinar-phone" className="mb-1.5 block text-xs font-bold text-[#1D3432] dark:text-zinc-200">
                      <span className="sm:hidden">{copy.phoneFull}</span>
                      <span className="hidden sm:inline">{copy.phone}</span>{' '}
                      <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="webinar-phone"
                      type="tel"
                      required
                      maxLength={40}
                      autoComplete="tel"
                      value={whatsappPhone}
                      onChange={e => setWhatsappPhone(e.target.value)}
                      placeholder={copy.phonePlaceholder}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="webinar-email" className="mb-1.5 block text-xs font-bold text-[#1D3432] dark:text-zinc-200">
                      {copy.email} <span className="text-red-600">*</span>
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

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="webinar-city" className="mb-1.5 block text-xs font-bold text-[#1D3432] dark:text-zinc-200">
                      {copy.city} <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="webinar-city"
                      type="text"
                      required
                      maxLength={100}
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      placeholder={copy.cityPlaceholder}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="webinar-role" className="mb-1.5 block text-xs font-bold text-[#1D3432] dark:text-zinc-200">
                      {copy.role} <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="webinar-role"
                      required
                      value={role}
                      onChange={e => setRole(e.target.value as RoleOption | '')}
                      className={inputCls}
                    >
                      <option value="">{copy.rolePlaceholder}</option>
                      {ROLE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {activeLang === 'fr' ? opt.labelFr : opt.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {role === 'Other' && (
                  <div>
                    <label htmlFor="webinar-role-other" className="mb-1.5 block text-xs font-bold text-[#1D3432] dark:text-zinc-200">
                      {copy.roleOther}
                    </label>
                    <input
                      id="webinar-role-other"
                      type="text"
                      maxLength={80}
                      value={roleOther}
                      onChange={e => setRoleOther(e.target.value)}
                      placeholder={copy.roleOtherPlaceholder}
                      className={inputCls}
                    />
                  </div>
                )}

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
                  className="mt-2 inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#006B5E] px-6 text-[15px] font-bold text-white shadow-[0_8px_22px_rgba(0,107,94,0.26)] transition hover:bg-[#00584D] disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
                  <span>{submitting ? copy.submitting : copy.submit}</span>
                  {!submitting && <ArrowRight className="size-4" />}
                </button>

                <p className="pt-1 text-center text-xs text-[#6B7B78] dark:text-zinc-400">
                  {copy.formFoot}
                </p>
              </form>
            </div>
          )}

          {/* Step 3: Confirmation State */}
          {step === 'confirmed' && (
            <div className="py-3 text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#E7F5F2] text-[#006B5E] dark:bg-emerald-950/60 dark:text-emerald-400">
                <CheckCircle2 className="size-7" />
              </div>
              <p className="mt-4 text-xs font-bold uppercase tracking-wider text-[#006B5E] dark:text-emerald-400">
                {copy.confirmedBadge}
              </p>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#122D2B] lg:text-[28px] dark:text-white">
                {copy.confirmedTitle}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#5E6E6B] dark:text-zinc-400">
                {alreadyRegistered ? copy.confirmedUpdated : copy.confirmedBody}{' '}
                <strong className="text-[#122D2B] dark:text-white">{email.trim().toLowerCase()}</strong>.
              </p>

              <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-[#E4E2DC] bg-[#FAF9F7] px-4 py-3 text-xs dark:border-[#282d2c] dark:bg-[#171c1b]">
                <span className="font-bold">{copy.dateChip}</span>
                <span className="text-[#8B9794]">·</span>
                <span>{copy.durationChip}</span>
                <span className="text-[#8B9794]">·</span>
                <span>
                  {copy.confirmedLangLabel}:{' '}
                  <strong className="text-[#006B5E] dark:text-emerald-400">{copy.confirmedLangValue}</strong>
                </span>
              </div>

              <div className="mx-auto mt-3 max-w-md rounded-xl border border-[#CFE4DF] bg-[#F2F9F7] px-4 py-2.5 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <span className="font-bold text-[#122D2B] dark:text-white">Google Meet: </span>
                <a
                  href={DEFAULT_WEBINAR_MEET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-[#006B5E] underline break-all dark:text-emerald-400"
                >
                  {DEFAULT_WEBINAR_MEET_URL}
                </a>
              </div>

              <div className="mx-auto mt-5 max-w-sm">
                <WebinarCountdown lang={activeLang} size="sm" />
              </div>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                <button
                  type="button"
                  onClick={() => downloadWebinarIcs(activeLang)}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#006B5E] px-5 text-sm font-bold text-white hover:bg-[#00584D]"
                >
                  <Download className="size-4" />
                  {copy.addCalendar}
                </button>
                <button
                  type="button"
                  onClick={() => void copyShareUrl()}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#DCDAD3] bg-white px-5 text-sm font-bold text-[#122D2B] hover:bg-[#F6F5F2] dark:border-[#2e3432] dark:bg-[#171c1b] dark:text-white"
                >
                  {copied ? <Check className="size-4 text-[#006B5E]" /> : <Copy className="size-4" />}
                  {copied ? copy.copied : copy.copyLink}
                </button>
              </div>

              <p className="mt-6 text-xs text-[#6B7B78] dark:text-zinc-400">
                {copy.shareTitle}{' '}
                <Link to="/contractor-signup" className="font-bold text-[#006B5E] underline dark:text-emerald-400">
                  {copy.backHome}
                </Link>
              </p>
            </div>
          )}
        </div>

        {/* Desktop Anchored Footer */}
        <footer className="hidden items-center justify-between border-t border-[#ECEAE4] pt-5 text-xs text-[#72827F] lg:flex dark:border-[#1e2422] dark:text-zinc-500">
          <span>{copy.footerLeft}</span>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="transition hover:text-[#122D2B] dark:hover:text-zinc-300">
              {copy.privacy}
            </Link>
            <Link to="/" className="font-semibold text-[#006B5E] transition hover:underline dark:text-emerald-400">
              tryjalla.com
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
