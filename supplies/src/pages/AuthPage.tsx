import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowRight, Banknote, ClipboardCheck, Loader2, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { MAIN_APP_URL, supabase, suppliesCallbackOrigin } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/i18n';
import { registerSupplierAccount } from '@/lib/suppliers';

/**
 * Supabase returns success with `session: null` and `user.identities: []` when
 * `signUp()` is called for an email that already has a Groundwork account, and
 * sends NO confirmation email. Detecting that prevents a dead-end "check your inbox".
 */
function isExistingSupabaseAccount(
  user: { identities?: unknown[] | null } | null | undefined,
  session: unknown | null | undefined,
): boolean {
  if (session) return false;
  if (!user) return false;
  return Array.isArray(user.identities) && user.identities.length === 0;
}

const inputCls =
  'mt-1.5 h-[46px] w-full rounded-xl border border-[#DCE0DD] bg-[#F8F9F8] px-3.5 text-base sm:text-sm text-[#122D2B] placeholder:text-[#8A9693] outline-none transition focus:border-[#006B5E] focus:bg-white focus:ring-4 focus:ring-[#006B5E]/10';

export default function AuthPage({ defaultTab = 'supplier' }: { defaultTab?: 'login' | 'supplier' }) {
  const { session, refreshAccount } = useAuth();
  const { lang, isFr, setLang } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextPath = params.get('next') || '/';

  const [tab, setTab] = useState<'login' | 'supplier'>(defaultTab);
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [city, setCity] = useState('Douala');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [existingAccountPrompt, setExistingAccountPrompt] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  async function handleResendConfirmation() {
    if (!email.trim() || resending || cooldown > 0) return;
    setResending(true);
    setResendMsg(null);
    const { error: resendErr } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: `${suppliesCallbackOrigin()}/kyb` },
    });
    setResending(false);
    if (resendErr) {
      setResendMsg(
        isFr
          ? `Impossible de renvoyer pour l’instant (${resendErr.message}). Vérifiez vos spams ou patientez 1 minute.`
          : `Could not resend right now (${resendErr.message}). Check spam or wait a minute.`,
      );
      return;
    }
    setCooldown(60);
    setResendMsg(
      isFr
        ? `Nouveau lien envoyé à ${email.trim()}. Vérifiez aussi vos spams / courriers indésirables.`
        : `Fresh confirmation link sent to ${email.trim()}. Also check your spam/junk folder.`,
    );
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (err) throw new Error(err.message);
      await refreshAccount();
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : (isFr ? 'Échec de connexion' : 'Sign-in failed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || password.length < 8) {
      setError(
        isFr
          ? 'Entrez une adresse e-mail valide et un mot de passe d’au moins 8 caractères.'
          : 'Enter a valid email and a password of at least 8 characters.',
      );
      return;
    }
    if (!companyName.trim()) {
      setError(
        isFr
          ? 'Entrez le nom légal de votre entreprise pour créer votre compte fournisseur.'
          : 'Enter your registered company name to create a supplier storefront.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    setExistingAccountPrompt(false);
    setResendMsg(null);
    try {
      const { data, error: signErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${suppliesCallbackOrigin()}/kyb`,
          data: {
            full_name: fullName.trim() || companyName.trim() || email.split('@')[0],
            signup_intent: 'supplier',
            supplier_company_name: companyName.trim(),
            supplier_city: city.trim(),
          },
        },
      });
      if (signErr) throw new Error(signErr.message);

      if (data.session) {
        await registerSupplierAccount(companyName.trim(), city.trim() || 'Douala');
        await refreshAccount();
        navigate('/kyb', { replace: true });
      } else if (isExistingSupabaseAccount(data.user, data.session)) {
        setExistingAccountPrompt(true);
      } else {
        setCooldown(45);
        setDoneMsg(
          isFr
            ? `Lien de confirmation envoyé à ${email.trim()}. Ouvrez votre boîte mail (ou vos spams) pour activer votre compte fournisseur.`
            : `Confirmation link sent to ${email.trim()}. Check your inbox (and spam folder) to activate your supplier account.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : (isFr ? 'Échec de l’inscription' : 'Sign-up failed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleActivateSupplierForSignedInUser(e: React.FormEvent) {
    e.preventDefault();
    if (!companyName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await registerSupplierAccount(companyName.trim(), city.trim() || 'Douala');
      await refreshAccount();
      navigate('/kyb', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : (isFr ? 'Impossible de créer le compte fournisseur' : 'Could not create supplier storefront'),
      );
    } finally {
      setBusy(false);
    }
  }

  const steps = isFr
    ? ['Compte', 'RCCM & Dépôt', 'RIB Banque', 'Prix Magasin']
    : ['Account', 'RCCM & Yard', 'Bank RIB', 'Retail Prices'];

  function switchTab(next: 'login' | 'supplier') {
    setTab(next);
    setError(null);
    setDoneMsg(null);
    setExistingAccountPrompt(false);
    setResendMsg(null);
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F6F5F2] text-[#122D2B] lg:grid-cols-[1.08fr_0.92fr] lg:bg-white">
      {/* Left Full-Bleed Editorial Depot Hero */}
      <section className="relative flex min-h-[290px] flex-col justify-between overflow-hidden bg-[#0F2422] px-5 py-5 sm:px-8 sm:py-7 lg:min-h-screen lg:px-11 lg:py-9">
        <img
          src="/images/supplier-depot-hero.jpg"
          alt={isFr ? 'Dépôt de matériaux de construction partenaire Groundwork' : 'Groundwork partner building materials supply depot'}
          className="absolute inset-0 size-full object-cover object-[50%_24%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,27,25,0.62) 0%, rgba(11,27,25,0.14) 34%, rgba(11,27,25,0.20) 52%, rgba(11,27,25,0.88) 78%, rgba(10,24,22,0.97) 100%)',
          }}
        />

        {/* Hero Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-[#0F2422]/75 px-3.5 py-2 text-white backdrop-blur-md transition hover:bg-[#0F2422]/90"
          >
            <span className="flex size-6 items-center justify-center rounded-[7px] bg-[#006B5E] text-[13px] font-black text-white">
              G
            </span>
            <span className="text-sm font-extrabold tracking-tight">Groundwork Supplies</span>
            <span className="hidden text-[11px] font-medium text-white/75 sm:inline">by Jalla</span>
          </Link>

          <div className="inline-flex rounded-full border border-white/20 bg-[#0F2422]/75 p-0.5 text-[11px] font-bold text-white backdrop-blur-md">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded-full px-3 py-1 transition ${lang === 'en' ? 'bg-[#006B5E] text-white' : 'text-white/75 hover:text-white'}`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('fr')}
              className={`rounded-full px-3 py-1 transition ${lang === 'fr' ? 'bg-[#006B5E] text-white' : 'text-white/75 hover:text-white'}`}
            >
              FR
            </button>
          </div>
        </div>

        {/* Hero Bottom Value Proposition */}
        <div className="relative z-10 mt-16 max-w-xl pb-2 lg:mt-0 lg:pb-1">
          <p className="hidden text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#7CE0CE] lg:mb-2.5 lg:block">
            {isFr ? 'Groundwork Supplies · Cameroun' : 'Groundwork Supplies · Cameroon'}
          </p>
          <h1 className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.03em] text-white sm:text-3xl lg:text-[40px]">
            {isFr
              ? 'Approvisionnez des chantiers vérifiés au Cameroun.'
              : 'Supply active construction builds across Cameroon.'}
          </h1>
          <p className="mt-2.5 text-[13px] leading-relaxed text-white/88 sm:text-sm lg:mt-3.5 lg:text-[15.5px]">
            {isFr
              ? 'Recevez des appels d’offres financés directement depuis nos chantiers, gardez 100 % de votre prix net et soyez réglé par virement bancaire.'
              : 'Receive funded material requests directly from active Groundwork builds, keep 100% of your net quote, and settle by direct bank transfer.'}
          </p>

          <div className="mt-5 hidden flex-wrap gap-2.5 lg:flex">
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <ShieldCheck className="size-4 text-[#7CE0CE]" />
              {isFr ? '0 % Commission · 100 % Prix Net' : '0% Commission · 100% Net Quote'}
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <Banknote className="size-4 text-[#7CE0CE]" />
              {isFr ? 'Règlement Banque 50/50 ou 100 %' : '50/50 or 100% Bank Settlement'}
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
              <ClipboardCheck className="size-4 text-[#7CE0CE]" />
              {isFr ? 'Appels d’offres financés' : 'Funded Material RFQs'}
            </span>
          </div>
        </div>
      </section>

      {/* Right Full-Height Frameless Surface on Desktop (Rounded Card on Mobile Only) */}
      <main className="relative z-20 -mt-4 flex flex-col justify-between px-4 pb-10 sm:px-6 lg:mt-0 lg:bg-white lg:px-14 lg:py-9">
        {/* Desktop Top Navigation Row (replaces clunky black toggle bar) */}
        <div className="hidden items-center justify-between text-xs lg:flex">
          <a
            href={MAIN_APP_URL}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#6B7B78] transition hover:text-[#122D2B]"
          >
            {isFr ? '← Retour sur tryjalla.com' : '← Back to tryjalla.com'}
          </a>
          <div className="flex items-center gap-2 text-[#5E6E6B]">
            <span>
              {tab === 'supplier'
                ? (isFr ? 'Déjà inscrit ?' : 'Already registered?')
                : (isFr ? 'Nouveau fournisseur ?' : 'New supplier?')}
            </span>
            <button
              type="button"
              onClick={() => switchTab(tab === 'supplier' ? 'login' : 'supplier')}
              className="rounded-lg border border-[#DCE0DD] px-3 py-1.5 font-bold text-[#122D2B] transition hover:border-[#006B5E] hover:text-[#006B5E]"
            >
              {tab === 'supplier'
                ? (isFr ? 'Se connecter' : 'Sign in')
                : (isFr ? 'Créer un compte' : 'Create account')}
            </button>
          </div>
        </div>

        {/* Center Form Container — Frameless on Desktop, Clean Card on Mobile */}
        <div className="mx-auto w-full max-w-[460px] rounded-[22px] border border-[#E4E2DC] bg-white p-6 shadow-[0_14px_36px_rgba(18,45,43,0.07)] sm:p-7 lg:my-auto lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
          {/* Mobile-only quick switcher */}
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[#E4E2DC] bg-[#F6F5F2] p-1 text-xs font-bold lg:hidden">
            {([
              ['supplier', isFr ? 'Nouveau Fournisseur' : 'New Supplier'],
              ['login', isFr ? 'Connexion' : 'Sign In'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                className={`min-h-[36px] rounded-[9px] py-1.5 transition-all ${
                  tab === key ? 'bg-[#122D2B] text-white shadow-sm' : 'text-[#5C6B68]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Clean Architectural Heading */}
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.09em] text-[#006B5E]">
              {tab === 'login'
                ? (isFr ? 'Espace Fournisseur' : 'Supplier Portal')
                : (isFr ? 'Étape 1 sur 4 · Compte' : 'Step 1 of 4 · Account')}
            </p>
            <h2 className="mt-1.5 text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-[#122D2B]">
              {tab === 'login'
                ? (isFr ? 'Bon retour.' : 'Welcome back.')
                : (isFr ? 'Créer votre compte dépôt' : 'Create your supplier account')}
            </h2>
            <p className="mt-1.5 text-sm text-[#5E6E6B]">
              {tab === 'login'
                ? (isFr ? 'Connectez-vous pour gérer vos devis, livraisons et virements.' : 'Sign in to manage RFQs, dispatches, and bank settlements.')
                : (isFr ? 'Inscrivez votre entreprise pour recevoir les demandes de devis financées.' : 'Register your depot to start quoting funded construction orders.')}
            </p>
          </div>

          {/* Minimalist Hairline 4-Step Progress Bar (no heavy pill boxes) */}
          {tab === 'supplier' && (
            <div className="mt-6 grid grid-cols-4 gap-2">
              {steps.map((label, idx) => (
                <div key={label}>
                  <div
                    className={`h-1 rounded-full ${
                      idx === 0 ? 'bg-[#006B5E]' : 'bg-[#E6EAE7]'
                    }`}
                  />
                  <p
                    className={`mt-1.5 truncate text-[11px] font-semibold ${
                      idx === 0 ? 'text-[#122D2B]' : 'text-[#8A9693]'
                    }`}
                  >
                    {idx + 1}. {label}
                  </p>
                </div>
              ))}
            </div>
          )}

          {error && (
            <div role="alert" className="mt-5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2.5 text-xs font-semibold text-[#B42318]">
              {error}
            </div>
          )}

          <div className="mt-6">
            {existingAccountPrompt ? (
              <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-[#122D2B]">
                <p className="font-bold text-amber-900">
                  {isFr
                    ? 'Cet e-mail possède déjà un compte Groundwork.'
                    : 'This email already has a Groundwork account.'}
                </p>
                <p className="text-amber-900/90">
                  {isFr
                    ? `Aucun nouvel e-mail de confirmation n’a été envoyé car ${email.trim()} est déjà inscrit. Connectez-vous ci-dessous pour activer immédiatement votre espace fournisseur.`
                    : `No confirmation email was sent because ${email.trim()} is already registered. Sign in below to activate your supplier account right away.`}
                </p>
                <button
                  type="button"
                  onClick={() => switchTab('login')}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#122D2B] px-4 text-xs font-bold text-white transition hover:bg-[#1B3E3B]"
                >
                  <span>{isFr ? 'Se connecter avec cet e-mail' : 'Sign in with this email'}</span>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            ) : doneMsg ? (
              <div className="space-y-3 rounded-xl border border-[#B9DDD7] bg-[#E6F3F1] p-4 text-xs leading-relaxed text-[#122D2B]">
                <div className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 size-4 shrink-0 text-[#006B5E]" />
                  <div>
                    <strong>{isFr ? 'Vérifiez votre boîte mail !' : 'Check your email!'}</strong> {doneMsg}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#B9DDD7]/70 pt-3">
                  <button
                    type="button"
                    disabled={resending || cooldown > 0}
                    onClick={() => void handleResendConfirmation()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#006B5E]/30 bg-white px-3 py-1.5 text-[11.5px] font-bold text-[#006B5E] transition hover:bg-[#F3FAF8] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {resending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                    <span>
                      {cooldown > 0
                        ? (isFr ? `Renvoyer dans ${cooldown}s` : `Resend in ${cooldown}s`)
                        : (isFr ? 'Renvoyer le lien' : 'Resend confirmation email')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('login')}
                    className="text-[11.5px] font-bold text-[#122D2B] underline-offset-2 hover:underline"
                  >
                    {isFr ? 'Déjà confirmé ? Se connecter' : 'Already confirmed? Sign in'}
                  </button>
                </div>
                {resendMsg && (
                  <p className="text-[11px] font-medium text-[#1D4E47]">{resendMsg}</p>
                )}
              </div>
            ) : session && tab === 'supplier' ? (
              <form onSubmit={e => void handleActivateSupplierForSignedInUser(e)} className="space-y-4">
                <p className="rounded-xl bg-[#E6F3F1] p-3.5 text-xs text-[#122D2B]">
                  {isFr ? 'Connecté en tant que ' : 'Signed in as '}
                  <strong>{session.user.email}</strong>.{' '}
                  {isFr ? 'Créez votre vitrine fournisseur ci-dessous :' : 'Create your supplier profile below:'}
                </p>
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Nom légal de l’entreprise' : 'Registered Company Name'} <span className="text-red-600">*</span>
                  <input
                    required
                    value={companyName}
                    onChange={e => setCompanyName(e.target.value)}
                    placeholder={isFr ? 'ex. CamBuild Matériaux SARL' : 'e.g. CamBuild Materials SARL'}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Ville du dépôt principal' : 'Primary Depot City'} <span className="text-red-600">*</span>
                  <input
                    required
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="Douala"
                    className={inputCls}
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#006B5E] text-sm font-bold text-white shadow-[0_8px_20px_rgba(0,107,94,0.22)] transition hover:bg-[#00584D] disabled:opacity-50"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  <span>{isFr ? 'Ouvrir l’onboarding KYB (4 étapes)' : 'Open 4-Step KYB & Catalog Setup'}</span>
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>
            ) : tab === 'login' ? (
              <form onSubmit={e => void handleLogin(e)} className="space-y-4">
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Adresse e-mail' : 'Email Address'}
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder={isFr ? 'ventes@entreprise.cm' : 'sales@company.cm'}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Mot de passe' : 'Password'}
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#122D2B] text-sm font-bold text-white shadow-[0_8px_20px_rgba(18,45,43,0.18)] transition hover:bg-[#1B3E3B] disabled:opacity-50"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  <span>{isFr ? 'Se connecter' : 'Sign In'}</span>
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>
            ) : (
              <form onSubmit={e => void handleSignup(e)} className="space-y-4">
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Nom légal de l’entreprise' : 'Registered Company Name'} <span className="text-red-600">*</span>
                  <input
                    required
                    value={companyName}
                    onChange={e => setCompanyName(e.target.value)}
                    placeholder={isFr ? 'ex. CamBuild Matériaux SARL' : 'e.g. CamBuild Materials SARL'}
                    className={inputCls}
                  />
                </label>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-[#1D3432]">
                    {isFr ? 'Votre nom complet' : 'Your Full Name'} <span className="text-red-600">*</span>
                    <input
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      placeholder={isFr ? 'Directeur / Gérant' : 'Director / Manager'}
                      className={inputCls}
                    />
                  </label>
                  <label className="block text-xs font-bold text-[#1D3432]">
                    {isFr ? 'Ville du dépôt' : 'Primary Depot City'} <span className="text-red-600">*</span>
                    <input
                      required
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      placeholder="Douala"
                      className={inputCls}
                    />
                  </label>
                </div>
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Adresse e-mail' : 'Email Address'} <span className="text-red-600">*</span>
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder={isFr ? 'ventes@entreprise.cm' : 'sales@company.cm'}
                    className={inputCls}
                  />
                </label>
                <label className="block text-xs font-bold text-[#1D3432]">
                  {isFr ? 'Mot de passe (8+ caractères)' : 'Password (8+ chars)'} <span className="text-red-600">*</span>
                  <input
                    required
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#006B5E] text-sm font-bold text-white shadow-[0_8px_20px_rgba(0,107,94,0.22)] transition hover:bg-[#00584D] disabled:opacity-50"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  <span>{isFr ? 'Créer mon compte fournisseur' : 'Create Supplier Account'}</span>
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Clean Anchored Footer */}
        <div className="mx-auto mt-6 flex w-full max-w-[460px] flex-wrap items-center justify-between gap-2 text-xs text-[#6B7B78] lg:mx-0 lg:mt-0 lg:max-w-none lg:border-t lg:border-[#EEF0EE] lg:pt-4">
          <span>
            {isFr ? 'Vous commandez des matériaux ? ' : 'Ordering materials? '}
            <a href={MAIN_APP_URL} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] hover:underline">
              {isFr ? 'Ouvrir Groundwork ↗' : 'Open Groundwork ↗'}
            </a>
          </span>
          <Link to="/privacy" className="font-semibold hover:text-[#122D2B] hover:underline">
            {isFr ? 'Confidentialité & Conditions' : 'Privacy & Terms'}
          </Link>
        </div>
      </main>
    </div>
  );
}
