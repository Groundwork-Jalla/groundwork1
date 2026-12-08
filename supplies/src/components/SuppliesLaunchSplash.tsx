import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { isNativeSuppliesApp } from '@/components/NativeAppBridge';

const SPLASH_KEY = 'gw_supplies_native_splash_v2';

function shouldShowSplash(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('previewSplash') === '1') return true;
  } catch {
    // ignore
  }
  if (!isNativeSuppliesApp()) return false;
  try {
    return window.sessionStorage.getItem(SPLASH_KEY) !== '1';
  } catch {
    return true;
  }
}

/**
 * Full-viewport animated brand splash for native Android & iOS builds of Groundwork Supplies.
 * Centers "Groundwork Supplies · by Jalla" at exact screen center across all viewports.
 */
export function SuppliesLaunchSplash() {
  const { loading } = useAuth();
  const [mounted, setMounted] = useState<boolean>(() => shouldShowSplash());
  const [fadingOut, setFadingOut] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    const t = window.setTimeout(() => setMinElapsed(true), 1550);
    return () => window.clearTimeout(t);
  }, [mounted]);

  useEffect(() => {
    if (!mounted || !minElapsed || loading) return;
    setFadingOut(true);
    try {
      window.sessionStorage.setItem(SPLASH_KEY, '1');
    } catch {
      // ignore
    }
    const done = window.setTimeout(() => setMounted(false), 420);
    return () => window.clearTimeout(done);
  }, [mounted, minElapsed, loading]);

  if (!mounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Groundwork Supplies by Jalla"
      className={`fixed inset-0 z-[120] flex h-dvh w-screen items-center justify-center overflow-hidden bg-[#122D2B] px-6 text-white select-none transition-all duration-400 ease-out ${
        fadingOut ? 'pointer-events-none scale-[1.03] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.65) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.65) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          backgroundPosition: 'center center',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(180,216,191,0.16) 0%, rgba(18,45,43,0) 60%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center justify-center text-center">
        <h1
          className="gw-splash-title font-black leading-none text-white"
          style={{ fontSize: 'clamp(2.1rem, 9vw, 3.75rem)' }}
        >
          Groundwork
        </h1>
        <p
          className="gw-splash-sub mt-2 font-bold uppercase text-[#9ED3C7]"
          style={{ fontSize: 'clamp(0.75rem, 2.6vw, 0.95rem)' }}
        >
          Supplies
        </p>
        <div aria-hidden="true" className="gw-splash-line mt-3.5 h-px w-16 origin-center bg-[#b4d8bf]/60" />
        <p
          className="gw-splash-byline mt-3 font-medium uppercase text-[#d8ece0]/80"
          style={{ fontSize: 'clamp(0.72rem, 2.2vw, 0.9rem)' }}
        >
          by Jalla
        </p>
      </div>
    </div>
  );
}
