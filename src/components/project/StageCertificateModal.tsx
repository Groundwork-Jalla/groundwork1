import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { X, Printer } from 'lucide-react';
import { useStageLabels } from '@/lib/stage-labels';
import { useLanguage, useT, type TKey } from '@/lib/i18n';
import { useMoney } from '@/lib/budget/project-money-context';

// ── Props ─────────────────────────────────────────────────

export interface StageCertificateModalProps {
  stage: {
    stage_number: number;
    /** i18n key (migration 024); null falls back to `name`. */
    stage_key: string | null;
    name: string;
    completed_at: string | null;
    budget_pct: number | null;
    payment_milestone_usd: number | null;
  };
  project: {
    name: string;
    country: string;
    city: string | null;
    tier: string;
  };
  ownerName: string;
  onClose: () => void;
}

// ── Helpers ───────────────────────────────────────────────

function tierLabelKey(tier: string): TKey {
  if (tier === 'self_verify' || tier === 'starter') return 'certificate.tierSelfVerified';
  if (tier === 'jalla_verify')     return 'certificate.tierJallaVerified';
  if (tier === 'jalla_management') return 'certificate.tierJallaManagement';
  return 'certificate.tierSelfVerified';
}

// ── Component ─────────────────────────────────────────────

export function StageCertificateModal({
  stage,
  project,
  ownerName,
  onClose,
}: StageCertificateModalProps) {
  const { lang } = useLanguage();
  const t = useT();
  const money = useMoney();
  const { stageLabel } = useStageLabels();
  const dateLocale = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const completedDate = stage.completed_at
    ? new Date(stage.completed_at).toLocaleDateString(dateLocale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : new Date().toLocaleDateString(dateLocale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

  const locationStr = [project.city, project.country].filter(Boolean).join(', ');
  const progressPct = Math.min((stage.stage_number / 10) * 100, 100);

  // The certificate is the most formal document Groundwork produces, and it was the one
  // client surface still quoting dollars after the 9 Nov currency change — a client in
  // Douala was handed a certificate reading $41,837 against a build priced in francs.
  // Through the project's own currency now, like every other figure on the page: the
  // modal is opened from StageTracker, which renders inside ProjectMoneyProvider.
  const milestoneStr =
    stage.payment_milestone_usd != null ? money(stage.payment_milestone_usd) : '—';

  const details: Array<[string, string]> = [
    [t('certificate.fieldProject'),   project.name],
    [t('certificate.fieldLocation'),  locationStr || project.country],
    [t('certificate.fieldOwner'),     ownerName],
    [t('certificate.fieldCompleted'), completedDate],
    [t('certificate.fieldMilestone'), milestoneStr],
    [t('certificate.fieldVerifiedBy'), t(tierLabelKey(project.tier))],
  ];

  // Inject print styles that isolate only the certificate
  useEffect(() => {
    const style = document.createElement('style');
    style.id = 'gw-cert-print';
    style.textContent = `
      @media print {
        body * { visibility: hidden !important; }
        .gw-certificate,
        .gw-certificate * { visibility: visible !important; }
        .gw-certificate {
          position: fixed !important;
          inset: 0 !important;
          padding: 48px !important;
          background: white !important;
          box-sizing: border-box !important;
        }
      }
    `;
    document.head.appendChild(style);
    return () => {
      document.getElementById('gw-cert-print')?.remove();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="relative w-full max-w-lg bg-white dark:bg-[#1c1c1c] rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Modal header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-brand-border-grey dark:border-[#2c2c2c]">
          <p className="text-sm font-semibold text-brand-near-black dark:text-white">
            {t('certificate.modalTitle')}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-lg text-brand-mid-grey hover:bg-brand-off-white hover:text-brand-near-black dark:hover:bg-[#2c2c2c] dark:hover:text-white transition-colors"
            aria-label={t('common.close')}
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Certificate preview */}
        <div className="p-4 sm:p-5 overflow-y-auto max-h-[70dvh]">
          <div
            className="gw-certificate"
            style={{
              border: '1px solid #e0e0e0',
              borderRadius: '10px',
              padding: '20px',
              background: 'white',
              minHeight: '360px',
            }}
          >
            {/* Brand header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: '28px',
              }}
            >
              <div>
                <p
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '20px',
                    fontWeight: '800',
                    letterSpacing: '-0.5px',
                    margin: 0,
                    color: '#0d0d0d',
                  }}
                >
                  Groundwork
                </p>
                <p
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    color: '#999',
                    margin: '3px 0 0',
                    letterSpacing: '0.4px',
                  }}
                >
                  by Jalla
                </p>
              </div>
              <p
                style={{
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: '9px',
                  color: '#bbb',
                  margin: 0,
                  letterSpacing: '1.5px',
                  textTransform: 'uppercase',
                }}
              >
                {t('certificate.verifiedCompletion')}
              </p>
            </div>

            {/* Certificate title */}
            <div style={{ textAlign: 'center', marginBottom: '28px' }}>
              <p
                style={{
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: '10px',
                  letterSpacing: '3px',
                  textTransform: 'uppercase',
                  color: '#999',
                  margin: '0 0 8px',
                }}
              >
                {t('certificate.completionCertificate')}
              </p>
              <p
                style={{
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  fontSize: '20px',
                  fontWeight: '700',
                  margin: 0,
                  color: '#0d0d0d',
                  lineHeight: 1.3,
                }}
              >
                {t('project.stages.stageN', { n: stage.stage_number })}: {stageLabel(stage)}
              </p>
            </div>

            {/* Divider */}
            <div style={{ borderTop: '1px solid #e8e8e8', marginBottom: '20px' }} />

            {/* Detail rows */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(84px, 110px) minmax(0, 1fr)',
                gap: '10px 12px',
                marginBottom: '24px',
              }}
            >
              {details.map(([label, value]) => (
                <div key={label} style={{ display: 'contents' }}>
                  <p
                    style={{
                      fontFamily: 'system-ui, -apple-system, sans-serif',
                      fontSize: '11px',
                      color: '#999',
                      margin: 0,
                      fontWeight: '500',
                    }}
                  >
                    {label}
                  </p>
                  <p
                    style={{
                      fontFamily: 'system-ui, -apple-system, sans-serif',
                      fontSize: '11px',
                      color: '#0d0d0d',
                      margin: 0,
                      fontWeight: '600',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {value}
                  </p>
                </div>
              ))}
            </div>

            {/* Progress bar */}
            <div style={{ marginBottom: '24px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: '6px',
                }}
              >
                <p
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    color: '#999',
                    margin: 0,
                  }}
                >
                  {t('certificate.projectProgress')}
                </p>
                <p
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    color: '#0d0d0d',
                    margin: 0,
                    fontWeight: '600',
                  }}
                >
                  {t('certificate.stageOfTotal', { n: stage.stage_number, total: 10 })}
                </p>
              </div>
              <div
                style={{
                  height: '6px',
                  background: '#f0f0f0',
                  borderRadius: '999px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${progressPct}%`,
                    background: '#0d0d0d',
                    borderRadius: '999px',
                  }}
                />
              </div>
            </div>

            {/* Body text */}
            <p
              style={{
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                color: '#666',
                lineHeight: '1.7',
                margin: '0 0 24px',
                textAlign: 'center',
              }}
            >
              {t('certificate.bodyLine1', { n: stage.stage_number })}
              <br />
              {t('certificate.bodyLine2')}
            </p>

            {/* Footer */}
            <div
              style={{
                borderTop: '1px solid #e8e8e8',
                paddingTop: '14px',
                textAlign: 'center',
              }}
            >
              <p
                style={{
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: '9px',
                  color: '#bbb',
                  margin: 0,
                  letterSpacing: '0.5px',
                }}
              >
                Powered by Groundwork &middot; jalla.build
              </p>
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="safe-bottom-bar flex gap-3 px-5 pt-4 border-t border-brand-border-grey dark:border-[#2c2c2c]">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-brand-green text-white text-sm font-semibold py-2.5 hover:bg-brand-green-hover transition-colors"
          >
            <Printer className="size-4" />
            {t('certificate.printSavePdf')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 rounded-xl border border-brand-border-grey text-sm font-medium text-brand-mid-grey hover:text-brand-near-black dark:hover:text-white transition-colors"
          >
            {t('common.close')}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
