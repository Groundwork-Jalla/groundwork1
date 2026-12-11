import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowRight, Banknote, ClipboardCheck, Loader2, ShieldCheck } from 'lucide-react';
import { MAIN_APP_URL, supabase, suppliesCallbackOrigin } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/i18n';
import { registerSupplierAccount } from '@/lib/suppliers';

const inputCls =
  'mt-1.5 h-11 w-full rounded-xl border-[1.5px] border-[#DCDAD3] bg-white px-3.5 text-base sm:text-[13.5px] text-[#122D2B] placeholder:text-[#8B9794] outline-none transition focus:border-[#006B5E] focus:bg-[#FCFEFD] focus:ring-2 focus:ring-[#006B5E]/15';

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
  const [error, setError] = useState<string | null>(null);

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
      } else {
        setDoneMsg(
          isFr
            ? `Lien de confirmation envoyé à ${email.trim()}. Ouvrez votre boîte mail pour activer votre compte.`
            : `Confirmation link sent to ${email.trim()}. Check your inbox to activate your account.`,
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
    ? ['1. Compte', '2. RCCM', '3. RIB', '4. Prix']
    : ['1. Account', '2. RCCM', '3. Bank RIB', '4. Prices'];

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#FAF9F7] text-[#122D2B] lg:grid-cols-[1.12fr_0.88fr]">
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
            {isFr ? 'Portail Partenaire Fournisseur · Cameroun' : 'Supplier Partner Portal · Cameroon'}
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

      {/* Right Onboarding / Sign-In Card */}
      <main className="relative z-20 -mt-4 flex flex-col justify-center px-4 pb-10 sm:px-6 lg:mt-0 lg:px-12 lg:py-10">
        <div className="mx-auto w-full max-w-[490px] rounded-[22px] border border-[#E4E2DC] bg-white p-6 shadow-[0_18px_44px_rgba(18,45,43,0.07)] sm:p-8">
          {/* Header + Mode Toggle */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center rounded-full bg-[#E7F5F2] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#006B5E]">
                {isFr ? 'Partenaire Fournisseur' : 'Supplier Partner'}
              </span>
              <a
                href={MAIN_APP_URL}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-[#5C6B68] hover:text-[#006B5E]"
              >
                tryjalla.com ↗
              </a>
            </div>

            <div>
              <h2 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#122D2B]">
                {tab === 'login'
                  ? (isFr ? 'Connexion Fournisseur' : 'Supplier Sign In')
                  : (isFr ? 'Créer votre compte dépôt' : 'Create your supplier account')}
              </h2>
              <p className="mt-1 text-[13px] text-[#5E6E6B]">
                {tab === 'login'
                  ? (isFr ? 'Accédez à vos devis, expéditions et règlements bancaires.' : 'Access your RFQs, dispatch board, and bank settlements.')
                  : (isFr ? 'Inscrivez votre dépôt en 4 étapes rapides pour recevoir des devis.' : 'Onboard your depot in 4 quick steps to start quoting funded orders.')}
              </p>
            </div>

            {/* Clean Single-Row 4-Step Strip (never wraps awkwardly) */}
            {tab === 'supplier' && (
              <div className="grid grid-cols-4 gap-1.5">
                {steps.map((label, idx) => (
                  <div
                    key={label}
                    className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-bold ${
                      idx === 0
                        ? 'bg-[#122D2B] text-white'
                        : 'bg-[#F3F4F1] text-[#5C6B68]'
                    }`}
                  >
                    {label}
                  </div>
                ))}
              </div>
            )}

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E4E2DC] bg-[#F6F5F2] p-1 text-xs font-bold">
              {([
                ['supplier', isFr ? 'Nouveau Fournisseur' : 'New Supplier'],
                ['login', isFr ? 'Connexion' : 'Sign In'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setTab(key); setError(null); setDoneMsg(null); }}
                  className={`min-h-[38px] rounded-[9px] py-1.5 transition-all ${
                    tab === key
                      ? 'bg-[#122D2B] text-white shadow-sm'
                      : 'text-[#5C6B68] hover:text-[#122D2B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2.5 text-xs font-semibold text-[#B42318]">
              {error}
            </div>
          )}

          <div className="mt-5">
            {doneMsg ? (
              <div className="rounded-xl border border-[#B9DDD7] bg-[#E6F3F1] p-4 text-xs leading-relaxed text-[#122D2B]">
                <strong>{isFr ? 'Presque terminé !' : 'Almost there!'}</strong> {doneMsg}
              </div>
            ) : session && tab === 'supplier' ? (
              <form onSubmit={e => void handleActivateSupplierForSignedInUser(e)} className="space-y-3.5">
                <p className="rounded-xl bg-[#E6F3F1] p-3 text-xs text-[#122D2B]">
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
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[13px] bg-[#006B5E] text-[14.5px] font-bold text-white shadow-[0_8px_20px_rgba(0,107,94,0.22)] transition hover:bg-[#00584D] disabled:opacity-50"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  <span>{isFr ? 'Ouvrir l’onboarding KYB (4 étapes)' : 'Open 4-Step KYB & Catalog Setup'}</span>
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>
            ) : tab === 'login' ? (
              <form onSubmit={e => void handleLogin(e)} className="space-y-3.5">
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
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[13px] bg-[#122D2B] text-[14.5px] font-bold text-white shadow-[0_8px_20px_rgba(18,45,43,0.18)] transition hover:bg-[#1B3E3B] disabled:opacity-50"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  <span>{isFr ? 'Se connecter' : 'Sign In'}</span>
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>
            ) : (
              <form onSubmit={e => void handleSignup(e)} className="space-y-3.5">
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
                <div className="grid gap-3 sm:grid-cols-2">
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
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[13px] bg-[#006B5E] text-[14.5px] font-bold text-white shadow-[0_8px_20px_rgba(0,107,94,0.24)] transition hover:bg-[#00584D] disabled:opacity-50"
                >
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  <span>{isFr ? 'Créer mon compte fournisseur' : 'Create Supplier Account'}</span>
                  {!busy && <ArrowRight className="size-4" />}
                </button>
              </form>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEAE4] pt-4 text-xs text-[#6B7B78]">
            <span>
              {isFr ? 'Vous commandez des matériaux ? ' : 'Ordering materials? '}
              <a href={MAIN_APP_URL} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] hover:underline">
                {isFr ? 'App Groundwork ↗' : 'Groundwork App ↗'}
              </a>
            </span>
            <Link to="/privacy" className="font-semibold hover:text-[#122D2B] hover:underline">
              {isFr ? 'Confidentialité' : 'Privacy'}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
