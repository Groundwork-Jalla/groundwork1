import { Outlet, useLocation } from 'react-router';
import { SiteNav } from '@/components/shell/SiteNav';
import { SiteFooter } from '@/components/shell/SiteFooter';
import { LiveChatWidget } from '@/components/chat/LiveChatWidget';
import { isNativeApp } from '@/lib/mobile/runtime';

/**
 * Every signed-out page: landing, pricing, contractor application,
 * certificate verification, privacy, terms.
 *
 * These pages each used to supply their own chrome, or none — `contractor-apply`
 * had neither a navbar nor a footer, so a visitor arriving from an ad had no way
 * back into the site. The nav and footer now come from the route rather than from
 * each page, which is what makes that impossible to forget on the next public
 * page added.
 */
export default function PublicLayout() {
  const { pathname } = useLocation();

  // Inside the native mobile apps, `/` redirects straight into onboarding/dashboard
  // behind the animated brand splash — never render marketing navbar, footer, or chat.
  if (isNativeApp() && pathname === '/') {
    return <Outlet />;
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-white font-sans dark:bg-brand-rich-black">
      <SiteNav />
      <main className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
      <LiveChatWidget />
    </div>
  );
}
