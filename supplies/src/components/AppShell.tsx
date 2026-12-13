import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import {
  ClipboardList,
  ExternalLink,
  Landmark,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  ShieldCheck,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { kybStatusLabel, useI18n } from '@/i18n';
import { MAIN_APP_URL } from '@/lib/supabase';

export function AppShell({ children }: { children: ReactNode }) {
  const { session, user, isAdmin, isStaff, mySupplier, signOut } = useAuth();
  const { lang, isFr, setLang, t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const pageTitle = (() => {
    if (pathname.startsWith('/dispatch')) return isFr ? 'Chauffeur & Expédition' : 'Driver & Dispatch';
    if (pathname.startsWith('/ops-chat')) return isFr ? 'Messagerie Ops & Vocal' : 'Ops Chat & Voice';
    if (pathname.startsWith('/catalog')) return t('supplierCatalog');
    if (pathname.startsWith('/payouts')) return t('supplierPayouts');
    if (pathname.startsWith('/kyb')) return t('supplierKyb');
    if (pathname.startsWith('/admin/kyb')) return t('adminQueue');
    if (pathname.startsWith('/privacy')) return isFr ? 'Compte & Confidentialité' : 'Account & Privacy';
    return isFr ? 'Appels d’offres & Devis' : 'RFQs & Net Quotes';
  })();

  const roleChipText = mySupplier
    ? `${mySupplier.trade_name || mySupplier.legal_name} · KYB ${kybStatusLabel(mySupplier.kyb_status, isFr)}`
    : isAdmin || isStaff
      ? (isFr ? 'Staff · Conciergerie Fournisseur' : 'Staff · Supplier Concierge')
      : isFr
        ? 'Portail Partenaire Fournisseur'
        : 'Supplier Portal';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[42px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all ${
      isActive
        ? 'bg-[#006B5E] text-white shadow-[0_6px_16px_rgba(0,107,94,0.3)]'
        : 'text-white/75 hover:bg-white/8 hover:text-white'
    }`;

  async function handleSignOut() {
    await signOut();
    setDrawerOpen(false);
    navigate('/auth/login');
  }

  const sidebarContent = (
    <div className="flex h-full flex-col gap-4 bg-[#122D2B] p-5 text-white">
      <Link to="/" onClick={() => setDrawerOpen(false)} className="flex items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#006B5E] text-base font-black text-white shadow-sm">
          G
        </div>
        <div className="min-w-0">
          <div className="truncate text-[16px] font-black leading-none tracking-[-0.35px] text-white">
            Groundwork Supplies
          </div>
          <div className="mt-1 text-[10.5px] font-medium text-white/60">
            {isFr ? 'par Jalla · Portail Fournisseur' : 'by Jalla · Supplier Portal'}
          </div>
        </div>
      </Link>

      <div className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-[11px] font-semibold text-[#7CE0CE]">
        <span className="block truncate">{roleChipText}</span>
      </div>

      {/* Focused Supplier Navigation */}
      <div className="flex flex-col gap-1">
        <div className="px-3 pb-1 pt-1 text-[10px] font-extrabold uppercase tracking-[0.08em] text-white/45">
          {t('navSupplier')}
        </div>
        <NavLink to="/" end onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2.5">
            <ClipboardList className="size-4" />
            {isFr ? 'Appels d’offres & Devis' : 'RFQs & Net Quotes'}
          </span>
        </NavLink>
        <NavLink to="/dispatch" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2.5">
            <Truck className="size-4" />
            {isFr ? 'Chauffeur & Expédition' : 'Driver & Dispatch'}
          </span>
        </NavLink>
        <NavLink to="/ops-chat" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2.5">
            <MessageSquare className="size-4" />
            {isFr ? 'Messagerie Ops & Vocal' : 'Ops Chat & Calls'}
          </span>
        </NavLink>
        <NavLink to="/catalog" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2.5">
            <Package className="size-4" />
            {t('supplierCatalog')}
          </span>
        </NavLink>
        <NavLink to="/payouts" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2.5">
            <Landmark className="size-4" />
            {t('supplierPayouts')}
          </span>
        </NavLink>
        <NavLink to="/kyb" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2.5">
            <ShieldCheck className="size-4" />
            {t('supplierKyb')}
          </span>
        </NavLink>
      </div>

      {(isAdmin || isStaff) && (
        <div className="flex flex-col gap-1">
          <div className="px-3 pb-1 pt-1 text-[10px] font-extrabold uppercase tracking-[0.08em] text-white/45">
            {isFr ? 'Conciergerie Staff' : 'Staff Concierge'}
          </div>
          <NavLink to="/admin/kyb" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-2.5">
              <Store className="size-4" />
              {t('adminQueue')}
            </span>
          </NavLink>
        </div>
      )}

      <div className="mt-auto space-y-3 border-t border-white/10 pt-4">
        {session ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">
                {(user?.user_metadata?.full_name as string | undefined) || user?.email?.split('@')[0]}
              </p>
              <p className="truncate text-[10.5px] text-white/60">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={t('signOut')}
              className="rounded-lg p-1.5 text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/auth/login"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-xs font-bold text-white hover:bg-white/15"
            >
              <LogIn className="size-3.5" />
              {t('signIn')}
            </Link>
            <Link
              to="/auth/supplier-signup"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-[#006B5E] px-2.5 py-2 text-xs font-bold text-white hover:bg-[#007B6C]"
            >
              {isFr ? 'S’inscrire' : 'Register'}
            </Link>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-white/60">
          <span className="font-semibold text-white/80">
            {isFr ? '0 % Comm · Net 100 %' : '0% Fee · 100% Net'}
          </span>
          <Link to="/privacy" onClick={() => setDrawerOpen(false)} className="hover:text-white hover:underline">
            {isFr ? 'Confidentialité' : 'Privacy'}
          </Link>
        </div>
      </div>
    </div>
  );

  const needsOnboarding = Boolean(mySupplier && mySupplier.kyb_status !== 'approved');

  const mobileTabs = [
    { to: '/', label: lang === 'fr' ? 'Devis' : 'RFQs', icon: ClipboardList, end: true },
    { to: '/dispatch', label: lang === 'fr' ? 'Livrer' : 'Dispatch', icon: Truck },
    { to: '/ops-chat', label: 'Ops', icon: MessageSquare },
    { to: '/catalog', label: lang === 'fr' ? 'Stock' : 'Stock', icon: Package },
    needsOnboarding
      ? { to: '/kyb', label: lang === 'fr' ? 'Vérifier' : 'Onboard', icon: ShieldCheck }
      : { to: '/payouts', label: '50/50', icon: Landmark },
  ];

  return (
    <div className="min-h-screen bg-[#F7F6F3] text-[#122D2B]">
      {/* Mobile Header */}
      <header className="safe-top sticky top-0 z-40 flex items-center justify-between gap-2 bg-[#122D2B] px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Menu"
            onClick={() => setDrawerOpen(v => !v)}
            className="flex size-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
          >
            {drawerOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Link to="/" className="leading-tight">
            <div className="text-[16px] font-black tracking-[-0.4px]">Groundwork Supplies</div>
            <div className="text-[10.5px] font-medium text-white/75">{roleChipText}</div>
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'fr' : 'en')}
          className="min-h-[34px] rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white"
        >
          {lang.toUpperCase()}
        </button>
      </header>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[276px] max-w-[85vw] overflow-y-auto bg-[#122D2B] shadow-2xl">{sidebarContent}</div>
          <button type="button" aria-label="Close drawer" onClick={() => setDrawerOpen(false)} className="flex-1 bg-black/45" />
        </div>
      )}

      {/* Full-Width Desktop Shell */}
      <div className="grid min-h-screen w-full lg:grid-cols-[268px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen overflow-y-auto bg-[#122D2B] lg:block">
          {sidebarContent}
        </aside>

        <div className="flex min-w-0 flex-col pb-24 lg:pb-0">
          {/* Crisp Desktop Top Bar */}
          <header className="sticky top-0 z-30 hidden h-16 items-center justify-between gap-4 border-b border-[#E4E2DC] bg-white/95 px-8 backdrop-blur lg:flex">
            <div className="flex items-center gap-3">
              <h2 className="text-[15px] font-extrabold tracking-tight text-[#122D2B]">{pageTitle}</h2>
              <span className="rounded-full bg-[#E7F5F2] px-2.5 py-0.5 text-[11px] font-bold text-[#006B5E]">
                {isFr ? '0 % Commission · Virement Banque' : '0% Commission · Direct Bank Settlement'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-md px-2.5 py-1 transition ${lang === 'en' ? 'bg-[#122D2B] text-white' : 'text-[#5C6B68] hover:text-[#122D2B]'}`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('fr')}
                  className={`rounded-md px-2.5 py-1 transition ${lang === 'fr' ? 'bg-[#122D2B] text-white' : 'text-[#5C6B68] hover:text-[#122D2B]'}`}
                >
                  FR
                </button>
              </div>
              <a
                href={MAIN_APP_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E2DC] bg-white px-3 py-1.5 text-xs font-semibold text-[#122D2B] transition hover:border-[#006B5E] hover:text-[#006B5E]"
              >
                <span>tryjalla.com</span>
                <ExternalLink className="size-3.5" />
              </a>
            </div>
          </header>

          {needsOnboarding && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F5D79E] bg-[#FEF5E4] px-4 py-2.5 text-xs font-bold text-[#7A4700] lg:px-8">
              <span>
                {mySupplier?.kyb_status === 'pending_review'
                  ? (isFr ? 'Dossier KYB en cours de vérification · Ajoutez vos prix magasin' : 'KYB under review · Add your store retail prices meanwhile')
                  : (isFr ? 'Terminez votre onboarding fournisseur (4 étapes) pour recevoir les devis' : 'Finish 4-step Supplier Onboarding to unlock funded RFQs')}
              </span>
              <Link
                to={mySupplier?.kyb_status === 'pending_review' ? '/catalog' : '/kyb'}
                className="rounded-lg bg-[#122D2B] px-3 py-1 text-[11px] font-extrabold text-white"
              >
                {mySupplier?.kyb_status === 'pending_review'
                  ? (isFr ? 'Prix magasin →' : 'Retail Catalog →')
                  : (isFr ? 'Continuer KYB →' : 'Continue Onboarding →')}
              </Link>
            </div>
          )}

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 lg:px-8 lg:py-7">{children}</main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Supplier mobile navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[#E2E5E1] bg-white px-1.5 pt-1.5 shadow-[0_-4px_16px_rgba(18,45,43,0.06)] lg:hidden"
      >
        {mobileTabs.map(tab => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10.5px] font-bold transition-colors ${
                  isActive ? 'bg-[#E6F3F1] text-[#006B5E]' : 'text-[#6F7F7D]'
                }`
              }
            >
              <Icon className="size-4" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
