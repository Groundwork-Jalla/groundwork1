import { cn } from '@/lib/utils';
import type { ProcurementStatus } from '@/lib/supabase/procurement';

export type OrderViewerRole = 'homeowner' | 'contractor' | 'admin' | 'verifier' | 'supplier';

interface StepDef {
  n: number;
  en: string;
  fr: string;
}

const STEPS: readonly StepDef[] = [
  { n: 1, en: 'Request', fr: 'Demande' },
  { n: 2, en: 'Quotes', fr: 'Devis' },
  { n: 3, en: 'Offer', fr: 'Offre' },
  { n: 4, en: 'Funded', fr: 'Financé' },
  { n: 5, en: 'Dispatch', fr: 'Livraison' },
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
      return 6;
    case 'disputed':
      return 6;
    default:
      return 1;
  }
}

export interface NextActionCue {
  label: string;
  isYourTurn: boolean;
  tone: 'action' | 'waiting' | 'done' | 'alert';
}

export function getNextActionCue(
  status: ProcurementStatus,
  role: OrderViewerRole,
  fr = false,
): NextActionCue {
  if (status === 'completed') {
    return {
      label: fr ? '✓ Terminé · Au journal' : '✓ Done · In Ledger',
      isYourTurn: false,
      tone: 'done',
    };
  }
  if (status === 'disputed') {
    return role === 'admin'
      ? { label: fr ? '⚠ À vous : Résoudre l’écart' : '⚠ Your turn: Resolve Hold', isYourTurn: true, tone: 'alert' }
      : { label: fr ? '⚠ Écart en révision' : '⚠ Issue Under Review', isYourTurn: false, tone: 'alert' };
  }

  switch (status) {
    case 'submitted':
    case 'standardizing':
      return role === 'admin'
        ? { label: fr ? 'À vous : Envoyer RFQ' : 'Your turn: Send RFQs', isYourTurn: true, tone: 'action' }
        : { label: fr ? 'Attente Groundwork' : 'Waiting on Ops', isYourTurn: false, tone: 'waiting' };

    case 'sourcing_bids':
      if (role === 'supplier') {
        return { label: fr ? 'À vous : Prix net' : 'Your turn: Quote Net', isYourTurn: true, tone: 'action' };
      }
      return role === 'admin'
        ? { label: fr ? 'Attente devis fournisseurs' : 'Waiting on Quotes', isYourTurn: false, tone: 'waiting' }
        : { label: fr ? 'Devis en cours' : 'Getting Quotes', isYourTurn: false, tone: 'waiting' };

    case 'quote_ready':
      if (role === 'homeowner') {
        return { label: fr ? 'À vous : Valider offre (48h)' : 'Your turn: Approve Offer', isYourTurn: true, tone: 'action' };
      }
      if (role === 'contractor') {
        return { label: fr ? 'Attente propriétaire' : 'Waiting on Homeowner', isYourTurn: false, tone: 'waiting' };
      }
      return { label: fr ? 'Attente validation client' : 'Waiting on Buyer', isYourTurn: false, tone: 'waiting' };

    case 'awaiting_payment':
      if (role === 'admin') {
        return { label: fr ? 'À vous : Confirmer fonds' : 'Your turn: Confirm Funds', isYourTurn: true, tone: 'action' };
      }
      if (role === 'homeowner') {
        return { label: fr ? 'À vous : Faire le virement' : 'Your turn: Send Transfer', isYourTurn: true, tone: 'action' };
      }
      return { label: fr ? 'Attente virement' : 'Waiting on Transfer', isYourTurn: false, tone: 'waiting' };

    case 'paid_100':
      if (role === 'admin') {
        return { label: fr ? 'À vous : Verser avance' : 'Your turn: Release Upfront', isYourTurn: true, tone: 'action' };
      }
      return { label: fr ? 'Préparation départ' : 'Preparing Dispatch', isYourTurn: false, tone: 'waiting' };

    case 'upfront_50_paid':
      if (role === 'supplier') {
        return { label: fr ? 'À vous : Expédier camion' : 'Your turn: Dispatch Truck', isYourTurn: true, tone: 'action' };
      }
      return { label: fr ? 'Chargement dépôt' : 'Loading at Depot', isYourTurn: false, tone: 'waiting' };

    case 'dispatched':
      if (role === 'supplier') {
        return { label: fr ? 'À vous : Photo livraison' : 'Your turn: Upload Proof', isYourTurn: true, tone: 'action' };
      }
      return { label: fr ? 'Camion en route' : 'Truck En Route', isYourTurn: false, tone: 'waiting' };

    case 'delivered_verifying':
      if (role === 'verifier') {
        return { label: fr ? 'À vous : Vérifier site (24h)' : 'Your turn: Verify Site', isYourTurn: true, tone: 'action' };
      }
      if (role === 'homeowner' || role === 'contractor') {
        return { label: fr ? 'À vous : Confirmer (24h)' : 'Your turn: Confirm Receipt', isYourTurn: true, tone: 'action' };
      }
      return { label: fr ? 'Vérification 24h' : '24h Check Open', isYourTurn: false, tone: 'waiting' };

    case 'verified_ready_payout':
      if (role === 'admin') {
        return { label: fr ? 'À vous : Verser solde' : 'Your turn: Release Final', isYourTurn: true, tone: 'action' };
      }
      return { label: fr ? 'Vérifié · Solde prêt' : 'Verified · Settling', isYourTurn: false, tone: 'done' };

    default:
      return { label: status.replace(/_/g, ' '), isYourTurn: false, tone: 'waiting' };
  }
}

export function OrderProgressStrip({
  status,
  role,
  fr = false,
  compact = false,
}: {
  status: ProcurementStatus;
  role: OrderViewerRole;
  fr?: boolean;
  compact?: boolean;
}) {
  const activeStep = stepIndexForStatus(status);
  const completed = status === 'completed';
  const cue = getNextActionCue(status, role, fr);

  const badgeCls =
    cue.tone === 'action'
      ? 'bg-brand-green text-white shadow-sm'
      : cue.tone === 'alert'
        ? 'bg-rose-600 text-white'
        : cue.tone === 'done'
          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
          : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200';

  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1" aria-label={`Step ${activeStep} of 6`}>
          {STEPS.map(s => {
            const done = completed || s.n < activeStep;
            const current = !completed && s.n === activeStep;
            return (
              <span
                key={s.n}
                title={fr ? s.fr : s.en}
                className={cn(
                  'h-1.5 w-5 rounded-full transition-colors',
                  done
                    ? 'bg-brand-green'
                    : current
                      ? 'bg-amber-500'
                      : 'bg-slate-200 dark:bg-white/15',
                )}
              />
            );
          })}
          <span className="ml-1 font-mono text-[10px] font-bold text-brand-mid-grey">
            {activeStep}/6
          </span>
        </div>
        <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-bold', badgeCls)}>
          {cue.isYourTurn && <span className="mr-1 inline-block size-1.5 rounded-full bg-white align-middle" />}
          {cue.label}
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand-border-grey bg-white p-3.5 dark:border-white/10 dark:bg-[#1a1a1a]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {STEPS.map((s, idx) => {
            const done = completed || s.n < activeStep;
            const current = !completed && s.n === activeStep;
            return (
              <div key={s.n} className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold',
                    done
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : current
                        ? 'bg-brand-green text-white'
                        : 'bg-brand-off-white text-brand-mid-grey dark:bg-white/10',
                  )}
                >
                  <span>{done ? '✓' : s.n}</span>
                  <span>{fr ? s.fr : s.en}</span>
                </span>
                {idx < STEPS.length - 1 && (
                  <span className="text-[10px] text-brand-mid-grey/60" aria-hidden>
                    →
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold', badgeCls)}>
          {cue.isYourTurn && <span className="size-1.5 rounded-full bg-white" />}
          {cue.label}
        </span>
      </div>
    </div>
  );
}
