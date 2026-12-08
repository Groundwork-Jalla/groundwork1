import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: {
      addListener?: (
        eventName: string,
        listener: (event: Record<string, unknown>) => void,
      ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
      exitApp?: () => Promise<void>;
    };
    StatusBar?: {
      setStyle?: (options: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }) => Promise<void>;
      setBackgroundColor?: (options: { color: string }) => Promise<void>;
    };
    SplashScreen?: {
      hide?: () => Promise<void>;
    };
  };
}

declare global {
  interface Window {
    Capacitor?: CapacitorGlobal;
  }
}

export function isNativeSuppliesApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.Capacitor?.isNativePlatform?.() === true) return true;
    return window.location.protocol === 'capacitor:' || window.location.protocol === 'ionic:';
  } catch {
    return false;
  }
}

export function parseSuppliesDeepLink(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  let internal: string | null = null;
  if (parsed.protocol === 'com.tryjalla.supplies:' || parsed.protocol === 'groundwork-supplies:') {
    const host = parsed.host ? `/${parsed.host}` : '';
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    internal = `${host}${path || (host ? '' : '/')}${parsed.search}${parsed.hash}`;
  } else if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
    const host = parsed.host.toLowerCase();
    if (!['supplies.tryjalla.com', 'tryjalla.com', 'www.tryjalla.com'].includes(host)) return null;
    internal = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }
  if (!internal || !internal.startsWith('/') || internal.startsWith('//')) return null;
  return internal;
}

/**
 * Native Capacitor lifecycle bridge for iOS & Android builds of Groundwork Supplies.
 * Zero-overhead no-op on standard web browsers.
 */
export function NativeAppBridge() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!isNativeSuppliesApp()) return;
    document.documentElement.classList.add('native-app');

    const plugins = window.Capacitor?.Plugins;
    void plugins?.SplashScreen?.hide?.().catch(() => {});
    void plugins?.StatusBar?.setStyle?.({ style: 'DARK' }).catch(() => {});
    void plugins?.StatusBar?.setBackgroundColor?.({ color: '#122D2B' }).catch(() => {});

    type ListenerHandle = { remove: () => void | Promise<void> };
    const handles: ListenerHandle[] = [];
    const register = (maybe: Promise<ListenerHandle> | ListenerHandle | undefined) => {
      if (!maybe) return;
      if ('then' in maybe && typeof maybe.then === 'function') {
        void maybe.then(h => { if (h) handles.push(h); }).catch(() => {});
      } else if ('remove' in maybe) {
        handles.push(maybe);
      }
    };

    if (plugins?.App?.addListener) {
      register(
        plugins.App.addListener('appUrlOpen', event => {
          const url = typeof event?.url === 'string' ? event.url : '';
          const path = parseSuppliesDeepLink(url);
          if (path) navigate(path);
        }),
      );

      register(
        plugins.App.addListener('backButton', event => {
          const canGoBack = event?.canGoBack === true || window.history.length > 1;
          const isRootTab = ['/', '/dispatch', '/catalog', '/payouts', '/kyb', '/admin/kyb'].includes(
            location.pathname,
          );
          if (canGoBack && !isRootTab) {
            navigate(-1);
          } else {
            void plugins.App?.exitApp?.();
          }
        }),
      );
    }

    return () => {
      document.documentElement.classList.remove('native-app');
      for (const h of handles) {
        try { void h.remove(); } catch { /* ignore */ }
      }
    };
  }, [navigate, location.pathname]);

  return null;
}
