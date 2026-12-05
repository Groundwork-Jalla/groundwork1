import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { isNativeApp } from '@/lib/mobile/runtime';

const SPLASH_SESSION_KEY = 'gw_native_launch_splash_shown';
const MIN_DISPLAY_MS = 1650;
const REDUCED_MOTION_MS = 500;
const AUTH_WAIT_CEILING_MS = 2800;

function shouldShowLaunchSplash(): boolean {
  if (typeof window === 'undefined') return false;
  // Optional visual preview on web via ?previewSplash=1 (does not enable native API/origin routing).
  try {
    if (new URLSearchParams(window.location.search).get('previewSplash') === '1') {
      return true;
    }
  } catch {
    // ignore URL parse issues
  }
  if (!isNativeApp()) return false;
  try {
    return window.sessionStorage.getItem(SPLASH_SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}

function markLaunchSplashShown(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Full-screen animated brand splash shown on cold launch inside the native iOS &
 * Android apps before revealing onboarding ("How will you use Groundwork?") or
 * the signed-in user's dashboard.
 *
 * Uses viewport flexbox centering + fluid clamp() typography so "Groundwork by Jalla"
 * always settles at the exact geometric center of any screen size (compact phones,
 * tall flagship displays, foldables, and tablets in portrait or landscape).
 */
export function NativeLaunchSplash({
  onVisibilityChange,
}: {
  onVisibilityChange?: (visible: boolean) => void;
}) {
  const { loading, session, rolesChecked } = useAuth();
  const [visible, setVisible] = useState<boolean>(() => shouldShowLaunchSplash());
  const [minElapsed, setMinElapsed] = useState(false);
  const [ceilingElapsed, setCeilingElapsed] = useState(false);

  const reducedMotion = prefersReducedMotion();
  const authReady = !loading && (!session || rolesChecked);

  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [visible, onVisibilityChange]);

  useEffect(() => {
    if (!visible) return;
    const minTimer = window.setTimeout(
      () => setMinElapsed(true),
      reducedMotion ? REDUCED_MOTION_MS : MIN_DISPLAY_MS,
    );
    const ceilingTimer = window.setTimeout(
      () => setCeilingElapsed(true),
      AUTH_WAIT_CEILING_MS,
    );
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(ceilingTimer);
    };
  }, [visible, reducedMotion]);

  useEffect(() => {
    if (!visible) return;
    if (minElapsed && (authReady || ceilingElapsed)) {
      markLaunchSplashShown();
      setVisible(false);
    }
  }, [visible, minElapsed, authReady, ceilingElapsed]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="native-launch-splash"
          data-native-launch-splash
          role="status"
          aria-live="polite"
          aria-label="Groundwork by Jalla"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: reducedMotion ? 1 : 1.03,
            transition: { duration: reducedMotion ? 0.18 : 0.42, ease: [0.4, 0, 0.2, 1] },
          }}
          className="fixed inset-0 z-[120] flex h-dvh w-screen items-center justify-center overflow-hidden bg-[#122D2B] px-6 text-white select-none"
        >
          {/* Subtle architectural grid texture */}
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

          {/* Soft center glow */}
          <motion.div
            aria-hidden="true"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.82 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(180,216,191,0.14) 0%, rgba(18,45,43,0) 60%)',
            }}
          />

          {/* Centered brand lockup — settles at dead center on every viewport size */}
          <div className="relative z-10 flex w-full max-w-md flex-col items-center justify-center text-center">
            <motion.h1
              initial={
                reducedMotion
                  ? { opacity: 1 }
                  : { opacity: 0, y: 28, scale: 0.92, letterSpacing: '0.08em' }
              }
              animate={{ opacity: 1, y: 0, scale: 1, letterSpacing: '-0.025em' }}
              transition={{ duration: reducedMotion ? 0.01 : 0.72, ease: [0.22, 1, 0.36, 1] }}
              className="font-sans font-black leading-none text-white"
              style={{ fontSize: 'clamp(2.25rem, 9.5vw, 4rem)' }}
            >
              Groundwork
            </motion.h1>

            <motion.div
              aria-hidden="true"
              initial={reducedMotion ? { scaleX: 1, opacity: 0.45 } : { scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 0.45 }}
              transition={{
                duration: reducedMotion ? 0.01 : 0.5,
                delay: reducedMotion ? 0 : 0.3,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="mt-3.5 h-px w-16 origin-center bg-[#b4d8bf]"
            />

            <motion.p
              initial={
                reducedMotion
                  ? { opacity: 0.78 }
                  : { opacity: 0, y: 12, letterSpacing: '0.26em' }
              }
              animate={{ opacity: 0.78, y: 0, letterSpacing: '0.18em' }}
              transition={{
                duration: reducedMotion ? 0.01 : 0.56,
                delay: reducedMotion ? 0 : 0.42,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="mt-3 font-sans font-medium uppercase text-[#d8ece0]"
              style={{ fontSize: 'clamp(0.75rem, 2.4vw, 0.95rem)' }}
            >
              by Jalla
            </motion.p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
