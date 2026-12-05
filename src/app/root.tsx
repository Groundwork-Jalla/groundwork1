import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { AccountRoleSync } from '@/components/auth/AccountRoleSync';
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import { Analytics } from "@vercel/analytics/react";

import type { Route } from "./+types/root";
import { AuthProvider } from "@/contexts/AuthContext";
import { LanguageProvider, detectLang, translate, useT } from "@/lib/i18n";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { GA_ID } from "@/lib/analytics";
import { ClarityTracker } from "@/lib/clarity";
import { NativeAppBridge } from "@/components/mobile/NativeAppBridge";
import { NativeLaunchSplash } from "@/components/mobile/NativeLaunchSplash";
import { isNativeApp } from "@/lib/mobile/runtime";
import "../styles/globals.css";

const SAFE_GA_ID = GA_ID && /^G-[A-Z0-9]+$/i.test(GA_ID) ? GA_ID : '';
const SENTRY_DSN = (typeof import.meta !== 'undefined' && (import.meta.env?.VITE_SENTRY_DSN as string | undefined)?.trim()) || '';
const SUPABASE_ORIGIN = (() => {
  try {
    const raw = typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_SUPABASE_URL as string | undefined) : undefined;
    return raw ? new URL(raw).origin : '';
  } catch {
    return '';
  }
})();

const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap";

export const links: Route.LinksFunction = () => [
  { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
  { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
  // iOS ignores SVG for apple-touch-icon and falls back to a screenshot of the
  // page, so this slot needs a real raster. 512 is the size iOS prefers to
  // downscale from for home-screen icons.
  { rel: "apple-touch-icon", sizes: "512x512", href: "/logo-512.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  ...(SUPABASE_ORIGIN ? [{ rel: "preconnect", href: SUPABASE_ORIGIN, crossOrigin: "anonymous" as const }] : []),
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    // Both pre-paint scripts below deliberately mutate this element before React
    // hydrates — the theme script adds `class="dark"`, the language script rewrites
    // `lang`. React compares the prerendered markup against the mutated DOM and
    // warns on every route. The mutation is the point (it prevents a flash of the
    // wrong theme and gives screen readers the right language immediately), so the
    // warning is suppressed here rather than the behaviour being changed.
    /**
     * `translate="no"` is load-bearing, not a preference.
     *
     * Chrome's page translation rewrites text nodes in place. React then tries to insert
     * or remove a sibling of a node the translator has already replaced, and throws
     * `NotFoundError: Failed to execute 'insertBefore' on 'Node'` — which takes down the
     * whole tree into the error boundary. Reported as "Something went wrong. Please
     * refresh the page." on /work/projects with every frame of the stack inside React
     * itself and none in our code, which is the signature of this.
     *
     * Groundwork translates itself: the EN/FR switch is the supported way, and the
     * `lang` set below drives it. Browser translation on top of that is redundant and
     * costs the page.
     */
    <html lang="en" translate="no" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        {/* The older signal, which some Chrome versions honour where the attribute
            alone is ignored. Both, because one of them silently not applying is how
            this reached production in the first place. */}
        <meta name="google" content="notranslate" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#122d2b" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <title>Groundwork by Jalla</title>
        <Meta />
        {/* Apply saved theme class before first paint — prevents flash */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('theme');if(t==='dark'||(t===null&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}}catch(e){}})();` }} />
        {/*
          * The page background, inline, before the stylesheet exists.
          *
          * The theme class above is applied before first paint, but the colour it
          * selects lives in globals.css — so between the HTML arriving and the
          * stylesheet applying, the browser paints its own default WHITE. In dark mode
          * that is a full-screen white flash on every cold load, and it is long enough
          * to film: 1.8 seconds of it was recorded in the orientation walkthrough on
          * 9 Nov 2026, which is how it was finally noticed.
          *
          * Inline, so it applies with the document and waits for nothing. #141414 is
          * the same value `html.dark body` sets, and the two must be changed together.
          */}
        <style dangerouslySetInnerHTML={{ __html: 'html{background-color:#fff}html.dark{background-color:#141414}' }} />
        {/* Resolve language before first paint so <html lang> is correct for
            screen readers and browser translate prompts. Mirrors detectLang(). */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var l=localStorage.getItem('lang');if(l!=='en'&&l!=='fr'){var c=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language];l='en';for(var i=0;i<c.length;i++){if(typeof c[i]==='string'&&c[i].toLowerCase().indexOf('fr')===0){l='fr';break;}}}document.documentElement.lang=l;}catch(e){}})();` }} />
        <Links />
        <noscript>
          <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
        </noscript>
        {SAFE_GA_ID && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${SAFE_GA_ID}`} />
            <script dangerouslySetInnerHTML={{ __html: `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${SAFE_GA_ID}');
` }} />
          </>
        )}
      </head>
      {/* Belt and braces: the subtree React actually reconciles. */}
      <body translate="no">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/**
 * Shown during SPA JS module hydration before the first route mounts.
 * Eliminates blank frames and React Router's missing-HydrateFallback warning.
 */
export function HydrateFallback() {
  if (isNativeApp()) {
    return <div className="min-h-dvh w-full bg-[#122D2B]" aria-hidden="true" />;
  }
  return (
    <div className="flex min-h-dvh items-center justify-center bg-white dark:bg-[#141414]">
      <div className="size-7 animate-spin rounded-full border-2 border-[#e4e3df] border-t-[#122d2b] dark:border-white/15 dark:border-t-white" />
    </div>
  );
}

/**
 * Rendered as the error-boundary fallback, which sits inside LanguageProvider —
 * so it can translate. AppInner itself cannot: it *renders* the provider, so a
 * hook called there runs outside its own context and throws.
 */
function ErrorFallback() {
  const t = useT();
  /**
   * A way out, not just a sentence.
   *
   * This was a bare line of grey text, which is what a contractor saw after pressing
   * Submit work — with no indication that the submission had in fact succeeded and
   * nothing to press. Reported twice as "it takes me to an empty page".
   *
   * The reload is not cosmetic: the commonest cause here is a DOM mutated from outside
   * React (a browser translating the page), and React cannot recover from that in place
   * — only a fresh document can. So the honest instruction is also the working one.
   */
  return (
    <div className="p-8 space-y-3" role="alert">
      <p className="text-sm text-brand-near-black dark:text-white">{t('errors.generic')}</p>
      <p className="text-xs text-brand-mid-grey">{t('errors.workMayBeSaved')}</p>
      <button
        type="button"
        onClick={() => { window.location.reload(); }}
        className="rounded-lg bg-brand-green px-4 py-2 text-xs font-semibold text-white"
      >
        {t('errors.reload')}
      </button>
    </div>
  );
}

/**
 * Lightweight React error boundary that keeps the 146 KB `@sentry/react` chunk off
 * the cold-start critical path while still reporting crashes to Sentry when configured.
 */
class AppErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    if (!SENTRY_DSN) return;
    void import('@/lib/sentry')
      .then(({ Sentry }) => Sentry.captureException(error, { extra: { componentStack: info.componentStack } }))
      .catch(() => {});
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function SkipToMainLink() {
  const t = useT();
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-9999 focus:rounded-md focus:bg-brand-green focus:px-4 focus:py-2 focus:text-sm focus:text-white focus:shadow-lg"
    >
      {t('nav.skipToContent')}
    </a>
  );
}

function DeferredTelemetry() {
  useEffect(() => {
    if (typeof document !== 'undefined' && !document.querySelector('link[data-gw-fonts]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = GOOGLE_FONTS_HREF;
      link.dataset.gwFonts = '1';
      document.head.appendChild(link);
    }
    if (!SENTRY_DSN) return;
    const load = () => { void import('@/lib/sentry').catch(() => {}); };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number })
        .requestIdleCallback(load, { timeout: 3000 });
      return () => {
        (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(load, 2000);
    return () => clearTimeout(timer);
  }, []);
  return isNativeApp() ? null : <Analytics />;
}

export default function App() {
  const [splashActive, setSplashActive] = useState(false);

  return (
    <LanguageProvider>
      <AuthProvider>
        {/* Inside AuthProvider: the theme is stored on the user's profile, so the
            provider needs the session to read it back on a new device. */}
        <ThemeProvider>
          <AppErrorBoundary fallback={<ErrorFallback />}>
            <SkipToMainLink />
            <div id="main-content">
              <NativeAppBridge splashActive={splashActive} />
              <NativeLaunchSplash onVisibilityChange={setSplashActive} />
              <ClarityTracker />
              <DeferredTelemetry />
              <AccountRoleSync />
              <Outlet />
            </div>
          </AppErrorBoundary>
        </ThemeProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const lang = typeof window !== 'undefined' ? detectLang() : 'en';
  let message = translate(lang, 'errors.boundaryOops');
  let details = translate(lang, 'errors.generic');
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : translate(lang, 'errors.boundaryError');
    details =
      error.status === 404
        ? translate(lang, 'errors.notFound')
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="safe-top safe-bottom pt-16 p-4 container mx-auto">
      <h1 className="text-xl font-bold text-brand-near-black dark:text-white">{message}</h1>
      <p className="mt-2 text-sm text-brand-mid-grey">{details}</p>
      {stack && (
        <pre className="mt-4 w-full p-4 overflow-x-auto text-xs">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
