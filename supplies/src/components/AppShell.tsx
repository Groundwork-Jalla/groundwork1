import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import {
  ClipboardList,
  Landmark,
  LogIn,
  LogOut,
  Menu,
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
  const [drawerOpen, setDrawerOpen] = useState(false);

  const roleChipText = mySupplier
    ? `${mySupplier.trade_name || mySupplier.legal_name} · KYB ${kybStatusLabel(mySupplier.kyb_status, isFr)}`
    : isAdmin || isStaff
      ? (isFr ? 'Staff · Conciergerie Fournisseur' : 'Staff · Supplier Concierge')
      : isFr
        ? 'Portail Partenaire Fournisseur'
        : 'Supplier Partner App';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[42px] items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-[12.5px] font-semibold transition-all ${
      isActive
        ? 'bg-[#122D2B] text-white'
        : 'text-[#4A5A58] hover:bg-[#F6F7F4] hover:text-[#122D2B]'
    }`;

  async function handleSignOut() {
    await signOut();
    setDrawerOpen(false);
    navigate('/');
  }

  const sidebarContent = (
    <div className="flex h-full flex-col gap-3.5 bg-white p-4">
      <Link to="/" onClick={() => setDrawerOpen(false)} className="flex items-center gap-2.5">
        <div className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#006B5E] text-base font-black text-white">
          G
        </div>
        <div>
          <div className="text-[17px] font-black leading-none tracking-[-0.4px] text-[#122D2B]">Groundwork Supplies</div>
          <div className="mt-0.5 text-[10.5px] font-semibold text-[#6F7F7D]">
            {lang === 'fr' ? 'par Jalla · App Fournisseur' : 'by Jalla · Supplier Partner App'}
          </div>
        </div>
      </Link>

      <div className="inline-flex items-center gap-1.5 rounded-[9px] border border-[#B9DDD7] bg-[#E6F3F1] px-2.5 py-1.5 text-[11px] font-bold text-[#006B5E]">
        <span className="truncate">{roleChipText}</span>
      </div>

      {/* 4 Focused Supplier Tabs */}
      <div className="flex flex-col gap-1">
        <div className="px-2.5 pb-0.5 pt-1 text-[10px] font-extrabold uppercase tracking-[0.65px] text-[#6F7F7D]">
          {t('navSupplier')}
        </div>
        <NavLink to="/" end onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2">
            <ClipboardList className="size-4" />
            {lang === 'fr' ? 'Appels d’offres & Devis' : 'RFQs & Net Quotes'}
          </span>
        </NavLink>
        <NavLink to="/dispatch" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2">
            <Truck className="size-4" />
            {lang === 'fr' ? 'Chauffeur & Expédition' : 'Driver & Dispatch'}
          </span>
        </NavLink>
        <NavLink to="/catalog" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2">
            <Package className="size-4" />
            {t('supplierCatalog')}
          </span>
        </NavLink>
        <NavLink to="/payouts" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2">
            <Landmark className="size-4" />
            {t('supplierPayouts')}
          </span>
        </NavLink>
        <NavLink to="/kyb" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-4" />
            {t('supplierKyb')}
          </span>
        </NavLink>
      </div>

      {(isAdmin || isStaff) && (
        <div className="flex flex-col gap-1">
          <div className="px-2.5 pb-0.5 pt-1 text-[10px] font-extrabold uppercase tracking-[0.65px] text-[#6F7F7D]">
            {isFr ? 'Conciergerie Staff' : 'Staff Concierge'}
          </div>
          <NavLink to="/admin/kyb" onClick={() => setDrawerOpen(false)} className={navLinkClass}>
            <span className="flex items-center gap-2">
              <Store className="size-4" />
              {t('adminQueue')}
            </span>
          </NavLink>
        </div>
      )}

      <div className="mt-auto space-y-2.5 border-t border-[#E2E5E1] pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#E2E5E1] bg-[#F6F7F4] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded-md px-2.5 py-1 ${lang === 'en' ? 'bg-[#122D2B] text-white' : 'text-[#4A5A58]'}`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('fr')}
              className={`rounded-md px-2.5 py-1 ${lang === 'fr' ? 'bg-[#122D2B] text-white' : 'text-[#4A5A58]'}`}
            >
              FR
            </button>
          </div>
          <a
            href={MAIN_APP_URL}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-semibold text-[#006B5E] hover:underline"
          >
            tryjalla.com ↗
          </a>
        </div>

        {session ? (
          <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E2E5E1] bg-[#F6F7F4] px-2.5 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#122D2B]">
                {(user?.user_metadata?.full_name as string | undefined) || user?.email?.split('@')[0]}
              </p>
              <p className="truncate text-[10px] text-[#6F7F7D]">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={t('signOut')}
              className="rounded-lg p-1.5 text-[#4A5A58] hover:bg-white hover:text-[#122D2B]"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <Link
              to="/auth/login"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[9px] bg-[#122D2B] px-2.5 py-2 text-[11.5px] font-bold text-white"
            >
              <LogIn className="size-3.5" />
              {t('signIn')}
            </Link>
            <Link
              to="/auth/supplier-signup"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[38px] items-center justify-center rounded-[9px] bg-[#006B5E] px-2.5 py-2 text-[11.5px] font-bold text-white"
            >
              {lang === 'fr' ? 'S’inscrire' : 'Register'}
            </Link>
          </div>
        )}

        <div className="text-[11px] leading-[1.45] text-[#6F7F7D]">
          <strong className="text-[#122D2B]">
            {isFr ? '0 % Commission · 100 % Prix Net' : '0% Commission · 100% Net Quote'}
          </strong>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="rounded-[6px] bg-[#E6F3F1] px-2 py-0.5 text-[10px] font-bold text-[#122D2B]">
              {isFr ? 'Virement Banque 50/50' : '50/50 Bank Settlement'}
            </span>
            <Link to="/privacy" onClick={() => setDrawerOpen(false)} className="text-[10.5px] font-semibold text-[#6F7F7D] hover:text-[#006B5E] hover:underline">
              {isFr ? 'Confidentialité' : 'Privacy'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );

  const needsOnboarding = Boolean(mySupplier && mySupplier.kyb_status !== 'approved');

  const mobileTabs = [
    { to: '/', label: lang === 'fr' ? 'Devis' : 'RFQs', icon: ClipboardList, end: true },
    { to: '/dispatch', label: lang === 'fr' ? 'Livrer' : 'Dispatch', icon: Truck },
    { to: '/catalog', label: lang === 'fr' ? 'Stock' : 'Stock', icon: Package },
    needsOnboarding
      ? { to: '/kyb', label: lang === 'fr' ? 'Vérifier' : 'Onboard', icon: ShieldCheck }
      : { to: '/payouts', label: '50/50', icon: Landmark },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#122D2B]">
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'fr' : 'en')}
            className="min-h-[34px] rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white"
          >
            {lang.toUpperCase()}
          </button>
        </div>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[276px] max-w-[85vw] overflow-y-auto bg-white shadow-2xl">{sidebarContent}</div>
          <button type="button" aria-label="Close drawer" onClick={() => setDrawerOpen(false)} className="flex-1 bg-black/45" />
        </div>
      )}

      <div className="mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen overflow-y-auto border-r border-[#E2E5E1] bg-white lg:block">
          {sidebarContent}
        </aside>
        <div className="flex min-w-0 flex-col pb-24 lg:pb-0">
          {needsOnboarding && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F5D79E] bg-[#FEF5E4] px-4 py-2.5 text-xs font-bold text-[#7A4700] lg:px-6">
              <span>
                {mySupplier?.kyb_status === 'pending_review'
                  ? (lang === 'fr' ? 'Dossier KYB en cours de vérification · Ajoutez vos prix magasin' : 'KYB under review · Add your store retail prices meanwhile')
                  : (lang === 'fr' ? 'Terminez votre onboarding fournisseur (4 étapes) pour recevoir les devis' : 'Finish 4-step Supplier Onboarding to unlock funded RFQs')}
              </span>
              <Link
                to={mySupplier?.kyb_status === 'pending_review' ? '/catalog' : '/kyb'}
                className="rounded-lg bg-[#122D2B] px-3 py-1 text-[11px] font-extrabold text-white"
              >
                {mySupplier?.kyb_status === 'pending_review'
                  ? (lang === 'fr' ? 'Prix magasin →' : 'Retail Catalog →')
                  : (lang === 'fr' ? 'Continuer KYB →' : 'Continue Onboarding →')}
              </Link>
            </div>
          )}
          <main className="flex-1 px-4 py-5 lg:px-6 lg:py-6">{children}</main>
        </div>
      </div>

      <nav
        aria-label="Supplier mobile navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-[#E2E5E1] bg-white px-2 pt-1.5 shadow-[0_-4px_16px_rgba(18,45,43,0.06)] lg:hidden"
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
