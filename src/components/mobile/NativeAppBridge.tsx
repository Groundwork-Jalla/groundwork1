import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useTheme } from '@/contexts/ThemeContext';
import { installNativeApiBridge, isNativeApp, parseNativeDeepLink } from '@/lib/mobile/runtime';

const ROOT_TABS = new Set(['/', '/dashboard', '/projects', '/work', '/work/projects', '/verifiers', '/admin']);

/**
 * Native Capacitor lifecycle bridge.
 *
 * Completely inert on web browsers (`!isNativeApp()`). Inside the iOS/Android
 * Capacitor shell, it:
 * 1. Marks `<html class="native-app">` for safe-area and overscroll rules.
 * 2. Installs the `/api/*` origin bridge so all existing API calls reach production.
 * 3. Routes incoming Universal Links / App Links (both cold-start and warm-start) into React Router.
 * 4. Handles the Android hardware back button gracefully inside app history.
 * 5. Syncs Capacitor 8 `SystemBars` and `StatusBar` appearance with Groundwork's Light/Dark theme.
 * 6. Hides the native SplashScreen once the UI is mounted.
 */
export function NativeAppBridge({ splashActive = false }: { splashActive?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();
  const pathnameRef = useRef(location.pathname);
  const searchRef = useRef(location.search);

  useEffect(() => {
    pathnameRef.current = location.pathname;
    searchRef.current = location.search;
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!isNativeApp()) return;
    let active = true;
    document.documentElement.classList.add('native-app');
    const teardownFetch = installNativeApiBridge();

    const plugins = window.Capacitor?.Plugins;
    void plugins?.SplashScreen?.hide?.().catch(() => {});

    type ListenerHandle = { remove: () => void | Promise<void> };
    const handles: ListenerHandle[] = [];
    const register = (maybeHandle: Promise<ListenerHandle> | ListenerHandle | undefined) => {
      if (!maybeHandle) return;
      if ('then' in maybeHandle && typeof maybeHandle.then === 'function') {
        void maybeHandle
          .then((h: ListenerHandle) => {
            if (!h) return;
            if (!active) {
              try { void h.remove(); } catch { /* ignore */ }
              return;
            }
            handles.push(h);
          })
          .catch(() => {});
      } else if ('remove' in maybeHandle) {
        handles.push(maybeHandle);
      }
    };

    if (plugins?.App?.getLaunchUrl) {
      void plugins.App.getLaunchUrl()
        .then(res => {
          if (!active || !res?.url) return;
          const path = parseNativeDeepLink(res.url);
          if (path && path !== pathnameRef.current) navigate(path, { replace: true });
        })
        .catch(() => {});
    }

    if (plugins?.App?.addListener) {
      register(
        plugins.App.addListener('appUrlOpen', event => {
          const url = typeof event?.url === 'string' ? event.url : '';
          const path = parseNativeDeepLink(url);
          if (path) navigate(path);
        }),
      );

      register(
        plugins.App.addListener('backButton', event => {
          const canGoBack = event?.canGoBack === true || window.history.length > 1;
          const isOnboardingRoot = pathnameRef.current === '/auth/signup' && !searchRef.current;
          const isRootTab = ROOT_TABS.has(pathnameRef.current) || isOnboardingRoot;
          if (canGoBack && !isRootTab) {
            navigate(-1);
          } else {
            void plugins.App?.exitApp?.();
          }
        }),
      );
    }

    return () => {
      active = false;
      teardownFetch();
      document.documentElement.classList.remove('native-app');
      for (const h of handles) {
        try { void h.remove(); } catch { /* ignore */ }
      }
    };
  }, [navigate]);

  useEffect(() => {
    if (!isNativeApp()) return;
    const isDark = splashActive || theme === 'dark';
    // Capacitor 8 SystemBars & StatusBar: 'DARK' = light icons on dark bg; 'LIGHT' = dark icons on light bg.
    const barStyle = isDark ? 'DARK' : 'LIGHT';
    void window.Capacitor?.Plugins?.SystemBars?.setStyle?.({ style: barStyle }).catch(() => {});
    const statusBar = window.Capacitor?.Plugins?.StatusBar;
    if (statusBar) {
      void statusBar.setStyle?.({ style: barStyle }).catch(() => {});
      void statusBar
        .setBackgroundColor?.({ color: splashActive ? '#122D2B' : isDark ? '#141414' : '#ffffff' })
        .catch(() => {});
    }
  }, [theme, splashActive]);

  return null;
}
