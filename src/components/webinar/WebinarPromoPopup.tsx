import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Calendar, Clock, X } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { WEBINAR_END_MS, WebinarCountdown } from './WebinarCountdown';

const DISMISS_KEY = 'gw_webinar_popup_dismissed_20261222';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000;

function wasDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function WebinarPromoPopup() {
  const { lang } = useLanguage();
  const isFr = lang === 'fr';
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (Date.now() >= WEBINAR_END_MS) return;
    if (wasDismissedRecently()) return;
    const timer = window.setTimeout(() => setOpen(true), 2200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function dismiss() {
    setOpen(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors in private mode.
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="webinar-popup-title"
      onClick={dismiss}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-[460px] overflow-hidden rounded-[24px] border border-[#E4E2DC] bg-white shadow-[0_24px_64px_rgba(12,28,26,0.34)]"
      >
        {/* Top Hero Image Banner */}
        <div className="relative h-44 w-full overflow-hidden bg-[#0F2422]">
          <img
            src="/images/webinar-contractors-hero.jpg"
            alt={isFr ? 'Session en direct Groundwork pour Entrepreneurs' : 'Groundwork Contractor Live Session'}
            className="size-full object-cover object-[50%_24%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,27,25,0.45) 0%, rgba(11,27,25,0.12) 45%, rgba(10,24,22,0.92) 100%)',
            }}
          />

          <button
            type="button"
            onClick={dismiss}
            aria-label={isFr ? 'Fermer' : 'Close'}
            className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md transition hover:bg-black/70"
          >
            <X className="size-4" />
          </button>

          <span className="absolute left-4 top-3.5 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#006B5E]/90 px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-white">
            <span className="size-1.5 rounded-full bg-emerald-300" />
            {isFr ? 'Webinaire Gratuit · 22 déc.' : 'Free Live Webinar · Dec 22'}
          </span>

          <div className="absolute inset-x-4 bottom-3.5 text-white">
            <h2 id="webinar-popup-title" className="text-[19px] font-extrabold leading-tight tracking-tight">
              {isFr
                ? 'Le marché de la diaspora : comment se faire remarquer, choisir et inspirer confiance.'
                : 'The Diaspora Market: How to Get Noticed, Chosen and Trusted.'}
            </h2>
          </div>
        </div>

        {/* Popup Body */}
        <div className="space-y-4 p-5 sm:p-6">
          <p className="text-[13.5px] leading-relaxed text-[#4E5E5B]">
            {isFr
              ? 'Apprenez à gérer vos projets plus intelligemment, protéger votre activité et rassurer vos clients avec Groundwork par Jalla.'
              : 'Learn how to manage projects smarter, protect your business and keep clients confident with Groundwork by Jalla.'}
          </p>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#122D2B]">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2F5F4] px-2.5 py-1">
              <Calendar className="size-3.5 text-[#006B5E]" />
              {isFr ? 'Mar. 22 déc. 2026' : 'Tue, Dec 22, 2026'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2F5F4] px-2.5 py-1">
              <Clock className="size-3.5 text-[#006B5E]" />
              {isFr ? '20h00 – 21h00 WAT · EN / FR' : '8:00 – 9:00 PM WAT · EN / FR'}
            </span>
          </div>

          <WebinarCountdown lang={isFr ? 'fr' : 'en'} size="sm" />

          <div className="flex flex-col gap-2 pt-1">
            <Link
              to="/webinar?utm_source=landing_popup&utm_campaign=dec22_webinar"
              onClick={dismiss}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#006B5E] px-5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(0,107,94,0.24)] transition hover:bg-[#00584D]"
            >
              <span>{isFr ? 'S’inscrire pour participer' : 'Register to attend'}</span>
              <ArrowRight className="size-4" />
            </Link>
            <button
              type="button"
              onClick={dismiss}
              className="py-1.5 text-center text-xs font-semibold text-[#6B7B78] transition hover:text-[#122D2B]"
            >
              {isFr ? 'Plus tard' : 'Maybe later'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
