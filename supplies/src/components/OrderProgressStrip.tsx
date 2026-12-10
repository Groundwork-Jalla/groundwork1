import type { ProcurementStatus } from '@/lib/procurement';

const STEPS = [
  { n: 1, en: 'Request', fr: 'Demande' },
  { n: 2, en: 'Quote', fr: 'Devis' },
  { n: 3, en: 'Offer', fr: 'Offre' },
  { n: 4, en: 'Funded', fr: 'Financé' },
  { n: 5, en: 'Dispatch', fr: 'Départ' },
  { n: 6, en: 'Verified', fr: 'Vérifié' },
] as const;

function stepIndexForStatus(status: ProcurementStatus): number {
  switch (status) {
    case 'submitted':
    case 'standardizing':
      return 1;
    case 'sourcing_bids':
      return 2;
    case 'quote_ready':
    case 'awaiting_payment':
      return 3;
    case 'paid_100':
    case 'upfront_50_paid':
      return 4;
    case 'dispatched':
      return 5;
    case 'delivered_verifying':
    case 'verified_ready_payout':
    case 'completed':
    case 'disputed':
      return 6;
    default:
      return 1;
  }
}

function supplierCue(status: ProcurementStatus, isFr: boolean): { label: string; yourTurn: boolean; tone: 'action' | 'wait' | 'done' | 'alert' } {
  if (status === 'completed') return { label: isFr ? '✓ Payé · Terminé' : '✓ Settled · Done', yourTurn: false, tone: 'done' };
  if (status === 'disputed') return { label: isFr ? '⚠ Écart en cours' : '⚠ Issue Open', yourTurn: false, tone: 'alert' };
  switch (status) {
    case 'sourcing_bids':
      return { label: isFr ? 'À vous : Prix net' : 'Your turn: Quote Net', yourTurn: true, tone: 'action' };
    case 'quote_ready':
    case 'awaiting_payment':
      return { label: isFr ? 'Attente acheteur' : 'Waiting on Buyer', yourTurn: false, tone: 'wait' };
    case 'paid_100':
      return { label: isFr ? 'Avance en cours' : 'Upfront Clearing', yourTurn: false, tone: 'wait' };
    case 'upfront_50_paid':
      return { label: isFr ? 'À vous : Expédier' : 'Your turn: Dispatch', yourTurn: true, tone: 'action' };
    case 'dispatched':
      return { label: isFr ? 'À vous : Photo site' : 'Your turn: Site Photo', yourTurn: true, tone: 'action' };
    case 'delivered_verifying':
      return { label: isFr ? 'Contrôle 24h' : '24h Site Check', yourTurn: false, tone: 'wait' };
    case 'verified_ready_payout':
      return { label: isFr ? 'Vérifié · Solde prêt' : 'Verified · Paying', yourTurn: false, tone: 'done' };
    default:
      return { label: isFr ? 'En cours' : 'In Progress', yourTurn: false, tone: 'wait' };
  }
}

export function OrderProgressStrip({
  status,
  isFr = false,
}: {
  status: ProcurementStatus;
  isFr?: boolean;
}) {
  const activeStep = stepIndexForStatus(status);
  const completed = status === 'completed';
  const cue = supplierCue(status, isFr);

  const badgeCls =
    cue.tone === 'action'
      ? 'bg-[#006B5E] text-white'
      : cue.tone === 'alert'
        ? 'bg-[#B42318] text-white'
        : cue.tone === 'done'
          ? 'bg-[#E6F3F1] text-[#006B5E]'
          : 'bg-[#FEF5E4] text-[#9A5B00]';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E5E1] bg-[#F6F7F4] px-3 py-2">
      <div className="flex flex-wrap items-center gap-1">
        {STEPS.map((s, idx) => {
          const done = completed || s.n < activeStep;
          const current = !completed && s.n === activeStep;
          return (
            <div key={s.n} className="flex items-center gap-1">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  done
                    ? 'bg-[#E6F3F1] text-[#006B5E]'
                    : current
                      ? 'bg-[#122D2B] text-white'
                      : 'bg-white text-[#6F7F7D]'
                }`}
              >
                <span>{done ? '✓' : s.n}</span>
                <span className="hidden sm:inline">{isFr ? s.fr : s.en}</span>
              </span>
              {idx < STEPS.length - 1 && <span className="text-[9px] text-[#9BA6A4]">→</span>}
            </div>
          );
        })}
      </div>

      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${badgeCls}`}>
        {cue.yourTurn && <span className="size-1.5 rounded-full bg-white" />}
        {cue.label}
      </span>
    </div>
  );
}
