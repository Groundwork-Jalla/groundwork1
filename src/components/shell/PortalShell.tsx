import { useEffect, useState, type ReactNode } from 'react';
import { Form, Link, useLocation, useSearchParams } from 'react-router';
import { Menu, X, LogOut, Search, CircleHelp, type LucideIcon } from 'lucide-react';
import { GroundworkLogo } from '@/components/ui/GroundworkLogo';
import { LanguageToggle } from '@/components/ui/LanguageToggle';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useT, type TKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface PortalLink { to: string; label: TKey; icon: LucideIcon; matchPrefix?: boolean }

export function PortalShell({ children, displayName, onLogout, home, links, tabs, roleKey, searchKey, scopeKey, helpTo, navLocked, topBarActions }: {
  children: ReactNode;
  displayName: string;
  onLogout: () => void;
  home: string;
  /**
   * The four destinations that become a bottom tab bar on a phone.
   *
   * Every approved mobile screen has one (30 Oct 2026). A hamburger hides the
   * whole product behind a tap, which on a site, one-handed, is a tap too many —
   * so the places somebody actually goes sit under the thumb, and the drawer
   * keeps the rest.
   */
  tabs?: string[];
  links: PortalLink[];
  roleKey: TKey;
  searchKey: TKey;
  /** The line under Help in the sidebar. Optional: the contractor shell dropped
   *  it 30 Oct 2026 (Philip) — "that's just completely unnecessary". */
  scopeKey?: TKey;
  helpTo?: string;
  /**
   * Render the navigation but refuse to follow it.
   *
   * For the one screen a contractor must answer before going anywhere — the client
   * question at the end of onboarding. The links stay visible, so somebody can see
   * what they are about to get, and are inert so there is exactly one way forward.
   * Hiding the sidebar entirely would read as a broken page rather than a decision.
   */
  navLocked?: boolean;
  /**
   * Shown in the top bar — the notification bell, for the shells that have one.
   *
   * The contractor and verifier surfaces had none at all, so a message notification
   * was written to the database and never appeared anywhere they could see it. The
   * client shell has had one since 009; this is the same bell, not a second one.
   */
  topBarActions?: ReactNode;
}) {
  const t = useT();
  const location = useLocation();
  const [params] = useSearchParams();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  return (
    <div className="min-h-screen bg-brand-off-white text-brand-near-black dark:bg-[#141414] dark:text-white">
      <a href="#portal-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3 focus:text-black">{t('nav.skipToContent')}</a>
      <header className="safe-top sticky top-0 z-30 border-b border-brand-border-grey bg-[#ffffff] dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
        <div className="flex min-h-16 items-center md:min-h-20">
        <div className="flex min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-5 md:w-60 md:shrink-0 md:border-r md:border-brand-border-grey dark:md:border-[#2c2c2c]">
          <button type="button" aria-label={t(open ? 'common.close' : 'nav.mainNavigation')} aria-expanded={open} aria-controls="portal-navigation" onClick={() => setOpen(!open)} className="flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-brand-off-white dark:hover:bg-[#2c2c2c] md:hidden">{open ? <X className="size-5" /> : <Menu className="size-5" />}</button>
          <span className="shrink-0 dark:hidden sm:hidden"><GroundworkLogo linkTo={home} size="sm" /></span>
          <span className="hidden shrink-0 dark:block sm:dark:hidden"><GroundworkLogo linkTo={home} size="sm" variant="light" /></span>
          <span className="hidden shrink-0 sm:block dark:hidden"><GroundworkLogo linkTo={home} size="lg" /></span>
          <span className="hidden shrink-0 sm:dark:block"><GroundworkLogo linkTo={home} size="lg" variant="light" /></span>
        </div>
        <Form action={home} method="get" className="relative mx-6 hidden max-w-lg flex-1 lg:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-mid-grey" />
          <input key={params.get('q')} type="search" name="q" defaultValue={params.get('q') ?? ''} aria-label={t(searchKey)} placeholder={t(searchKey)} className="w-full rounded-xl border border-brand-border-grey bg-brand-off-white py-2.5 pl-10 pr-4 text-base sm:text-xs outline-none focus:ring-2 focus:ring-brand-mid-grey dark:border-[#444] dark:bg-[#141414]" />
        </Form>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 px-3 sm:gap-3 sm:px-6">
          <LanguageToggle compact /><ThemeToggle compact />
          <div className="hidden border-l border-brand-border-grey pl-4 sm:block dark:border-[#2c2c2c]">
            <p className="max-w-48 truncate text-sm font-semibold">{displayName}</p>
            <p className="text-xs text-brand-mid-grey">{t(roleKey)}</p>
          </div>
          {topBarActions}
          <button type="button" onClick={onLogout} aria-label={t('common.logOut')} className="flex size-9 items-center justify-center rounded-lg hover:bg-brand-off-white dark:hover:bg-[#2c2c2c]"><LogOut className="size-4" /></button>
        </div>
        </div>
      </header>
      {open && <button aria-label={t('common.close')} onClick={() => setOpen(false)} className="fixed inset-0 top-[calc(4rem+env(safe-area-inset-top,0px))] z-30 bg-black/30 md:hidden" />}
      <aside id="portal-navigation" className={cn('safe-bottom fixed bottom-0 left-0 top-[calc(4rem+env(safe-area-inset-top,0px))] z-40 w-60 flex-col overflow-y-auto border-r border-brand-border-grey bg-[#ffffff] p-4 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] md:top-[calc(5rem+env(safe-area-inset-top,0px))] md:flex', open ? 'flex' : 'hidden')}>
        <nav aria-label={t('nav.mainNavigation')} className="space-y-2">
          {links.map(({ to, label, icon: Icon, matchPrefix }) => {
            const active = to === home ? location.pathname === home && !location.hash : matchPrefix ? location.pathname.startsWith(to) : `${location.pathname}${location.hash}` === to;
            const cls = cn('flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors', active ? 'bg-brand-green text-white' : 'text-brand-mid-grey hover:bg-brand-off-white dark:hover:bg-[#2c2c2c]');
            // Inert, not hidden: still legible, but it goes nowhere until the screen
            // behind it has been answered.
            if (navLocked) return <span key={to} aria-disabled="true" className={cn(cls, 'cursor-not-allowed opacity-40 hover:bg-transparent dark:hover:bg-transparent')}><Icon className="size-5" />{t(label)}</span>;
            return <Link key={to} to={to} onClick={() => setOpen(false)} aria-current={active ? 'page' : undefined} className={cls}><Icon className="size-5" />{t(label)}</Link>;
          })}
        </nav>
        <div className="mt-auto pt-12">
          {helpTo && <Link to={helpTo!} onClick={() => setOpen(false)} className="flex items-center gap-3 border-t border-brand-border-grey pt-5 text-sm font-medium dark:border-[#2c2c2c]"><CircleHelp className="size-5" />{t('nav.help')}</Link>}
          {scopeKey && <p className="mt-3 text-xs leading-relaxed text-brand-mid-grey">{t(scopeKey)}</p>}
        </div>
      </aside>
      <main id="portal-content" className={cn('min-w-0 px-4 py-6 sm:px-6 md:ml-60 lg:px-8', tabs?.length && 'pb-28 md:pb-6')}>
        <div className="mx-auto max-w-[1500px]">{children}</div>
      </main>

      {/* The phone tab bar. Hidden from md up, where the sidebar is already there. */}
      {tabs?.length ? (
        <nav aria-label={t('nav.mainNavigation')}
             className="safe-bottom-bar fixed inset-x-0 bottom-0 z-30 flex border-t border-brand-border-grey bg-white px-2 pt-2 md:hidden dark:border-[#2c2c2c] dark:bg-[#1e1e1e]">
          {tabs.map(to => {
            const link = links.find(l => l.to === to);
            if (!link) return null;
            const { icon: Icon, label, matchPrefix } = link;
            const active = to === home
              ? location.pathname === home
              : matchPrefix ? location.pathname.startsWith(to) : location.pathname === to;
            const body = (
              <>
                <Icon className="size-5" aria-hidden />
                <span className="text-[10px] leading-none">{t(label)}</span>
              </>
            );
            const cls = cn('flex flex-1 flex-col items-center gap-1.5 py-1.5',
              active ? 'font-semibold text-brand-green dark:text-[#86efac]' : 'text-brand-mid-grey');
            // Inert while the surface is gated, exactly as the drawer behaves.
            if (navLocked) return <span key={to} aria-disabled="true" className={cn(cls, 'opacity-40')}>{body}</span>;
            return (
              <Link key={to} to={to} aria-current={active ? 'page' : undefined} className={cls}>
                {body}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}
