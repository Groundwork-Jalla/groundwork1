import { Link } from 'react-router';
import { ArrowRight, Check } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';

export interface GuidedStep {
  id: string;
  labelEn: string;
  labelFr: string;
  hintEn: string;
  hintFr: string;
  ctaEn: string;
  ctaFr: string;
  to: string;
  done: boolean;
}

/**
 * High-clarity 3-step "Next Action" activation card for first-time contractors
 * and homeowners. Highlights one unmistakable primary CTA for whichever step is
 * incomplete and automatically hides once all 3 steps are complete.
 */
export function GuidedStartCard({
  audience,
  steps,
}: {
  audience: 'contractor' | 'homeowner';
  steps: GuidedStep[];
}) {
  const { lang } = useLanguage();
  const isFr = lang === 'fr';
  const nextStep = steps.find(s => !s.done);
  if (!nextStep) return null;

  const doneCount = steps.filter(s => s.done).length;

  return (
    <section
      data-guided-start={audience}
      aria-label={isFr ? 'Guide de démarrage rapide' : 'Quick start guide'}
      className="rounded-2xl border-2 border-brand-green/35 bg-gradient-to-br from-brand-green/[0.06] via-white to-white p-4 shadow-xs sm:p-5 dark:border-[#3e7d62] dark:from-[#122d2b]/70 dark:via-[#1b1b1b] dark:to-[#1b1b1b]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-brand-green dark:text-[#9ed3c7]">
            <span>
              {isFr
                ? `Démarrage rapide · ${doneCount}/${steps.length} terminé`
                : `Quick Start · ${doneCount} of ${steps.length} done`}
            </span>
          </div>
          <h2 className="mt-1 text-base font-bold text-brand-near-black dark:text-white sm:text-lg">
            {isFr ? `Prochaine étape : ${nextStep.labelFr}` : `Next step: ${nextStep.labelEn}`}
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-brand-mid-grey">
            {isFr ? nextStep.hintFr : nextStep.hintEn}
          </p>
        </div>

        <Link
          to={nextStep.to}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-brand-green-hover"
        >
          {isFr ? nextStep.ctaFr : nextStep.ctaEn}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      {/* 3 clear numbered step pills */}
      <ol className="mt-4 grid gap-2 sm:grid-cols-3">
        {steps.map((step, idx) => {
          const isCurrent = step.id === nextStep.id;
          return (
            <li
              key={step.id}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                step.done
                  ? 'border-brand-green/25 bg-brand-green/[0.06] text-brand-mid-grey dark:border-[#2e5a49] dark:bg-[#122d2b]/40'
                  : isCurrent
                    ? 'border-brand-green bg-white font-semibold text-brand-near-black shadow-2xs dark:border-[#4e9e78] dark:bg-[#222] dark:text-white'
                    : 'border-brand-border-grey bg-brand-off-white/60 text-brand-mid-grey dark:border-[#2c2c2c] dark:bg-[#181818]'
              }`}
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  step.done
                    ? 'bg-brand-green text-white'
                    : isCurrent
                      ? 'bg-brand-near-black text-white dark:bg-white dark:text-brand-near-black'
                      : 'border border-brand-border-grey bg-white text-brand-mid-grey dark:border-[#3c3c3c] dark:bg-[#222]'
                }`}
              >
                {step.done ? <Check className="size-3.5 stroke-[3]" aria-hidden /> : idx + 1}
              </span>
              <span className={`min-w-0 truncate ${step.done ? 'line-through' : ''}`}>
                {isFr ? step.labelFr : step.labelEn}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
