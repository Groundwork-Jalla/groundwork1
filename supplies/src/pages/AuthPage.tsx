import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Loader2, Store } from 'lucide-react';
import { supabase, suppliesCallbackOrigin } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/i18n';
import { registerSupplierAccount } from '@/lib/suppliers';

export default function AuthPage({ defaultTab = 'supplier' }: { defaultTab?: 'login' | 'supplier' }) {
  const { session, refreshAccount } = useAuth();
  const { isFr } = useI18n();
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

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-[16px] border border-[#E2E5E1] bg-white p-6 shadow-sm space-y-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F3F1] px-3 py-1 text-[11px] font-bold text-[#006B5E]">
            <Store className="size-3.5" />
            {isFr ? 'Groundwork Supplies · App Fournisseur' : 'Groundwork Supplies · Supplier Partner App'}
          </div>
          <h1 className="mt-2.5 text-[22px] font-extrabold tracking-[-0.4px] text-[#122D2B]">
            {tab === 'login'
              ? (isFr ? 'Connexion Fournisseur' : 'Supplier Sign In')
              : (isFr ? 'Onboarding Fournisseur' : 'Supplier Onboarding')}
          </h1>
          {tab === 'supplier' ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#4A5A58]">
              <span className="rounded-full bg-[#122D2B] px-2 py-0.5 text-white">
                {isFr ? '1. Compte' : '1. Account'}
              </span>
              <span>→</span>
              <span className="rounded-full bg-[#F6F7F4] px-2 py-0.5">
                {isFr ? '2. RCCM & Dépôt' : '2. RCCM & Yard'}
              </span>
              <span>→</span>
              <span className="rounded-full bg-[#F6F7F4] px-2 py-0.5">
                {isFr ? '3. RIB Banque' : '3. Bank RIB'}
              </span>
              <span>→</span>
              <span className="rounded-full bg-[#F6F7F4] px-2 py-0.5">
                {isFr ? '4. Prix Magasin' : '4. Retail Prices'}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs font-medium text-[#4A5A58]">
              {isFr ? '0 % Commission · Gardez 100 % de votre prix net.' : '0% Commission · Keep 100% of your net quote.'}
            </p>
          )}
        </div>

        {/* Supplier-Only Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[#E2E5E1] bg-[#F6F7F4] p-1 text-xs font-bold">
          {([
            ['supplier', isFr ? 'Nouveau Fournisseur' : 'New Supplier'],
            ['login', isFr ? 'Connexion' : 'Sign In'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => { setTab(key); setError(null); setDoneMsg(null); }}
              className={`min-h-[38px] rounded-[7px] py-1.5 transition-colors ${
                tab === key ? 'bg-[#122D2B] text-white' : 'text-[#4A5A58]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="rounded-[10px] border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2.5 text-xs font-semibold text-[#B42318]">
            {error}
          </div>
        )}

        {doneMsg ? (
          <div className="rounded-[12px] border border-[#B9DDD7] bg-[#E6F3F1] p-4 text-xs leading-relaxed text-[#122D2B]">
            <strong>{isFr ? 'Presque terminé !' : 'Almost there!'}</strong> {doneMsg}
          </div>
        ) : session && tab === 'supplier' ? (
          <form onSubmit={e => void handleActivateSupplierForSignedInUser(e)} className="space-y-3">
            <p className="rounded-[10px] bg-[#E6F3F1] p-3 text-xs text-[#122D2B]">
              {isFr ? 'Connecté en tant que ' : 'Signed in as '}
              <strong>{session.user.email}</strong>.{' '}
              {isFr ? 'Créez votre vitrine fournisseur agréé ci-dessous :' : 'Create your verified supplier storefront below:'}
            </p>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">
                {isFr ? 'Nom légal de l’entreprise *' : 'Registered Company Name *'}
              </span>
              <input
                required
                value={companyName}
                onChange={e => setCompanyName(e.target.value)}
                placeholder={isFr ? 'ex. CamBuild Matériaux SARL' : 'e.g. CamBuild Materials SARL'}
                className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">
                {isFr ? 'Ville du dépôt principal *' : 'Primary Depot City *'}
              </span>
              <input
                required
                value={city}
                onChange={e => setCity(e.target.value)}
                placeholder="Douala"
                className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm"
              />
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#006B5E] py-3 text-sm font-bold text-white hover:bg-[#00574D] disabled:opacity-50">
              {busy && <Loader2 className="size-4 animate-spin" />}
              {isFr ? 'Ouvrir l’onboarding KYB (4 étapes) →' : 'Open 4-Step KYB & Catalog Setup →'}
            </button>
          </form>
        ) : tab === 'login' ? (
          <form onSubmit={e => void handleLogin(e)} className="space-y-3">
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">{isFr ? 'Adresse e-mail' : 'Email Address'}</span>
              <input
                required
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={isFr ? 'ventes@entreprise.cm' : 'you@company.com'}
                className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">{isFr ? 'Mot de passe' : 'Password'}</span>
              <input required type="password" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#122D2B] py-3 text-sm font-bold text-white hover:bg-[#1A3E3B] disabled:opacity-50">
              {busy && <Loader2 className="size-4 animate-spin" />}
              {isFr ? 'Se connecter' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={e => void handleSignup(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs sm:col-span-2">
                <span className="font-bold text-[#4A5A58]">
                  {isFr ? 'Nom légal de l’entreprise *' : 'Registered Company Name *'}
                </span>
                <input
                  required
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  placeholder={isFr ? 'ex. CamBuild Matériaux SARL' : 'e.g. CamBuild Materials SARL'}
                  className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block text-xs">
                <span className="font-bold text-[#4A5A58]">{isFr ? 'Votre nom complet *' : 'Your Full Name *'}</span>
                <input
                  required
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder={isFr ? 'Directeur / Gérant' : 'Director / Manager'}
                  className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block text-xs">
                <span className="font-bold text-[#4A5A58]">{isFr ? 'Ville du dépôt *' : 'Primary Depot City *'}</span>
                <input required value={city} onChange={e => setCity(e.target.value)} placeholder="Douala" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              </label>
            </div>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">{isFr ? 'Adresse e-mail *' : 'Email Address *'}</span>
              <input
                required
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={isFr ? 'ventes@entreprise.cm' : 'sales@company.cm'}
                className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">{isFr ? 'Mot de passe (8+ car.) *' : 'Password (8+ chars) *'}</span>
              <input required type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#006B5E] py-3 text-sm font-bold text-white hover:bg-[#00574D] disabled:opacity-50">
              {busy && <Loader2 className="size-4 animate-spin" />}
              {isFr ? 'Créer mon compte fournisseur →' : 'Create Supplier Account →'}
            </button>
          </form>
        )}

        <div className="text-center text-xs text-[#6F7F7D]">
          {isFr ? 'Vous commandez des matériaux ? ' : 'Ordering materials? '}
          <a href="https://tryjalla.com" target="_blank" rel="noreferrer" className="font-semibold text-[#006B5E] hover:underline">
            {isFr ? 'Ouvrir l’app Groundwork →' : 'Open Main Groundwork App →'}
          </a>
        </div>
      </div>
    </div>
  );
}
