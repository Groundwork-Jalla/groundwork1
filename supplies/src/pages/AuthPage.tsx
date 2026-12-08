import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Loader2, Store } from 'lucide-react';
import { supabase, suppliesCallbackOrigin } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { registerSupplierAccount } from '@/lib/suppliers';

export default function AuthPage({ defaultTab = 'supplier' }: { defaultTab?: 'login' | 'supplier' }) {
  const { session, refreshAccount } = useAuth();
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
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || password.length < 8) {
      setError('Enter a valid email and a password of at least 8 characters.');
      return;
    }
    if (tab === 'supplier' && !companyName.trim()) {
      setError('Enter your registered company name to create a supplier storefront.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const isSup = tab === 'supplier';
      const { data, error: signErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${suppliesCallbackOrigin()}${isSup ? '/portal/kyb' : '/'}`,
          data: {
            full_name: fullName.trim() || companyName.trim() || email.split('@')[0],
            signup_intent: isSup ? 'supplier' : 'homeowner',
            supplier_company_name: isSup ? companyName.trim() : undefined,
            supplier_city: isSup ? city.trim() : undefined,
          },
        },
      });
      if (signErr) throw new Error(signErr.message);

      if (data.session) {
        if (isSup) {
          await registerSupplierAccount(companyName.trim(), city.trim() || 'Douala');
        }
        await refreshAccount();
        navigate(isSup ? '/portal/kyb' : nextPath, { replace: true });
      } else {
        setDoneMsg(`Confirmation link sent to ${email.trim()}. Check your inbox to activate your account.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-up failed');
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
      navigate('/portal/kyb', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create supplier storefront');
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
            Groundwork Supplies · Supplier Partner App
          </div>
          <h1 className="mt-2.5 text-[22px] font-extrabold tracking-[-0.4px] text-[#122D2B]">
            {tab === 'login' ? 'Supplier Sign In' : 'Supplier Onboarding'}
          </h1>
          {tab === 'supplier' ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#4A5A58]">
              <span className="rounded-full bg-[#122D2B] px-2 py-0.5 text-white">1. Account</span>
              <span>→</span>
              <span className="rounded-full bg-[#F6F7F4] px-2 py-0.5">2. RCCM &amp; Yard</span>
              <span>→</span>
              <span className="rounded-full bg-[#F6F7F4] px-2 py-0.5">3. Bank RIB</span>
              <span>→</span>
              <span className="rounded-full bg-[#F6F7F4] px-2 py-0.5">4. Retail Prices</span>
            </div>
          ) : (
            <p className="mt-1 text-xs font-medium text-[#4A5A58]">
              0% Commission · Keep 100% of your net quote.
            </p>
          )}
        </div>

        {/* Supplier-Only Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[#E2E5E1] bg-[#F6F7F4] p-1 text-xs font-bold">
          {([
            ['supplier', 'New Supplier'],
            ['login', 'Sign In'],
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
            <strong>Almost there!</strong> {doneMsg}
          </div>
        ) : session && tab === 'supplier' ? (
          <form onSubmit={e => void handleActivateSupplierForSignedInUser(e)} className="space-y-3">
            <p className="rounded-[10px] bg-[#E6F3F1] p-3 text-xs text-[#122D2B]">
              Signed in as <strong>{session.user.email}</strong>. Create your verified supplier storefront below:
            </p>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">Registered Company Name *</span>
              <input required value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="e.g. CamBuild Materials SARL" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">Primary Depot City *</span>
              <input required value={city} onChange={e => setCity(e.target.value)} placeholder="Douala" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#006B5E] py-3 text-sm font-bold text-white hover:bg-[#00574D] disabled:opacity-50">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Open 4-Step KYB &amp; Catalog Setup →
            </button>
          </form>
        ) : tab === 'login' ? (
          <form onSubmit={e => void handleLogin(e)} className="space-y-3">
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">Email Address</span>
              <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">Password</span>
              <input required type="password" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#122D2B] py-3 text-sm font-bold text-white hover:bg-[#1A3E3B] disabled:opacity-50">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Sign In
            </button>
          </form>
        ) : (
          <form onSubmit={e => void handleSignup(e)} className="space-y-3">
            {tab === 'supplier' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs sm:col-span-2">
                  <span className="font-bold text-[#4A5A58]">Registered Company Name *</span>
                  <input required value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="e.g. CamBuild Materials SARL" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
                </label>
                <label className="block text-xs">
                  <span className="font-bold text-[#4A5A58]">Your Full Name *</span>
                  <input required value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Director / Manager" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
                </label>
                <label className="block text-xs">
                  <span className="font-bold text-[#4A5A58]">Primary Depot City *</span>
                  <input required value={city} onChange={e => setCity(e.target.value)} placeholder="Douala" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
                </label>
              </div>
            )}
            {tab === 'buyer' && (
              <label className="block text-xs">
                <span className="font-bold text-[#4A5A58]">Full Name *</span>
                <input required value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your full name" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
              </label>
            )}
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">Email Address *</span>
              <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="sales@company.cm" className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <label className="block text-xs">
              <span className="font-bold text-[#4A5A58]">Password (8+ chars) *</span>
              <input required type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2.5 text-sm" />
            </label>
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#006B5E] py-3 text-sm font-bold text-white hover:bg-[#00574D] disabled:opacity-50">
              {busy && <Loader2 className="size-4 animate-spin" />}
              {tab === 'supplier' ? 'Create Supplier Account →' : 'Create Buyer Account →'}
            </button>
          </form>
        )}

        <div className="text-center text-xs text-[#6F7F7D]">
          <Link to="/" className="font-semibold text-[#006B5E] hover:underline">
            ← Continue browsing Verified Suppliers
          </Link>
        </div>
      </div>
    </div>
  );
}
