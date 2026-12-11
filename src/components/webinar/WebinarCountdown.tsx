import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

// Tuesday, December 22, 2026 · 8:00 PM – 9:00 PM WAT (19:00 – 20:00 UTC)
export const WEBINAR_TARGET_ISO = '2026-12-22T19:00:00Z';
export const WEBINAR_TARGET_MS = Date.parse(WEBINAR_TARGET_ISO);
// Hide promo popup cleanly 2 hours after start time.
export const WEBINAR_END_MS = WEBINAR_TARGET_MS + 2 * 60 * 60 * 1000;

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  status: 'upcoming' | 'live' | 'ended';
}

export function getCountdownParts(nowMs: number): CountdownParts {
  const diff = WEBINAR_TARGET_MS - nowMs;
  if (diff <= 0) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      status: nowMs < WEBINAR_END_MS ? 'live' : 'ended',
    };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, status: 'upcoming' };
}

export function useWebinarCountdown(): CountdownParts {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return getCountdownParts(now);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function WebinarCountdown({
  lang = 'en',
  size = 'md',
  className,
}: {
  lang?: 'en' | 'fr';
  size?: 'sm' | 'md';
  className?: string;
}) {
  const parts = useWebinarCountdown();
  const isFr = lang === 'fr';

  if (parts.status === 'live') {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-2 rounded-xl border border-[#006B5E]/30 bg-[#E7F5F2] px-3.5 py-2 text-xs font-bold text-[#006B5E] dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300',
          className,
        )}
      >
        <span className="size-2 animate-pulse rounded-full bg-[#006B5E] dark:bg-emerald-400" />
        {isFr ? 'Session en direct maintenant !' : 'Live session starting now!'}
      </div>
    );
  }

  if (parts.status === 'ended') {
    return (
      <div
        className={cn(
          'rounded-xl border border-[#DCE0DD] bg-[#F6F7F5] px-3.5 py-2 text-xs font-semibold text-[#5E6E6B] dark:border-[#2a302e] dark:bg-[#1a1f1e] dark:text-zinc-400',
          className,
        )}
      >
        {isFr ? 'La session du 22 décembre est terminée.' : 'The December 22 live session has concluded.'}
      </div>
    );
  }

  const units = [
    { value: pad2(parts.days), label: isFr ? 'Jours' : 'Days' },
    { value: pad2(parts.hours), label: isFr ? 'Heures' : 'Hours' },
    { value: pad2(parts.minutes), label: 'Min' },
    { value: pad2(parts.seconds), label: 'Sec' },
  ];

  return (
    <div className={cn('w-full', className)} aria-label={isFr ? 'Compte à rebours du webinaire' : 'Webinar countdown'}>
      <div className="mb-2.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.08em] text-[#5E6E6B] dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-[#006B5E] dark:bg-emerald-400" />
          {isFr ? 'Débute dans' : 'Starts in'}
        </span>
        <span className="text-[#006B5E] dark:text-emerald-400">
          {isFr ? '22 déc. · 20h00 WAT' : 'Dec 22 · 8:00 PM WAT'}
        </span>
      </div>
      <div className={cn('grid grid-cols-4', size === 'md' ? 'gap-3' : 'gap-2')}>
        {units.map(u => (
          <div
            key={u.label}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl border border-[#E2E5E2] bg-[#F7F8F7] text-center dark:border-[#27302d] dark:bg-[#171c1b]',
              size === 'md' ? 'px-2.5 py-3.5' : 'px-1.5 py-2 rounded-xl',
            )}
          >
            <span
              className={cn(
                'font-extrabold tabular-nums leading-none tracking-tight text-[#122D2B] dark:text-white',
                size === 'md' ? 'text-[26px] sm:text-[30px]' : 'text-lg sm:text-xl',
              )}
            >
              {u.value}
            </span>
            <span
              className={cn(
                'mt-1.5 font-bold uppercase tracking-wider text-[#6B7B78] dark:text-zinc-400',
                size === 'md' ? 'text-[10.5px]' : 'mt-1 text-[9.5px]',
              )}
            >
              {u.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
