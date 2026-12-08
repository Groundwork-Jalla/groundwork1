import { useState } from 'react';
import { Link } from 'react-router';
import { Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase, MAIN_APP_URL } from '@/lib/supabase';

/**
 * Mandatory App Store (Guideline 5.1.1(v)) & Google Play Store (Data Safety)
 * Privacy Policy, Terms & In-App Account Deletion Request screen.
 */
export default function AccountPrivacyPage() {
  const { session, user, signOut } = useAuth();
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDeletionRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !user) return;
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setError('Type DELETE to confirm your account deletion request.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: ticketErr } = await supabase.from('support_tickets').insert({
        user_id: user.id,
        name: (user.user_metadata?.full_name as string | undefined) || user.email || 'Groundwork Supplies User',
        email: user.email || '',
        category: 'account_deletion',
        subject: 'Account deletion request (Groundwork Supplies Mobile/Web)',
        message: reason.trim() || 'User requested permanent account deletion via Groundwork Supplies app.',
        status: 'open',
      });
      if (ticketErr) throw new Error(ticketErr.message);
      setSubmitted(true);
      await signOut();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit deletion request. Email support@tryjalla.com.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <div className="text-[10.5px] font-extrabold uppercase tracking-[0.65px] text-[#006B5E]">
          Legal, Privacy &amp; Data Safety
        </div>
        <h1 className="mt-0.5 text-[23px] font-extrabold tracking-[-0.5px] text-[#122D2B]">
          Privacy, Terms &amp; Account Controls
        </h1>
        <p className="mt-1 text-[12.5px] text-[#4A5A58]">
          Groundwork Supplies by Jalla connects verified construction material suppliers directly with Homeowners and Contractors.
        </p>
      </div>

      <section className="space-y-3 rounded-[14px] border border-[#E2E5E1] bg-white p-5 text-xs leading-relaxed text-[#4A5A58]">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#122D2B]">
          <ShieldCheck className="size-4 text-[#006B5E]" />
          How Your Data Is Used
        </div>
        <p>
          <strong>Account &amp; Business KYB Data:</strong> Name, email, phone number, and (for suppliers) RCCM, NIU, depot photos, and verified corporate bank/Mobile Money accounts are used solely to verify identity, display trusted supplier storefronts, and document material deliveries.
        </p>
        <p>
          <strong>Camera &amp; Photos:</strong> Used only when you explicitly capture or attach transfer receipts, depot yard photos, signed waybills, or site offload delivery proof.
        </p>
        <p>
          <strong>Non-Custodial Physical Goods:</strong> All material purchases are for physical construction supplies paid directly to KYB-verified suppliers with 0% buyer markup.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <a href={`${MAIN_APP_URL}/privacy`} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">
            Full Privacy Policy ↗
          </a>
          <a href={`${MAIN_APP_URL}/terms`} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">
            Terms of Service ↗
          </a>
          <a href="mailto:support@tryjalla.com" className="font-bold text-[#006B5E] underline">
            support@tryjalla.com
          </a>
        </div>
      </section>

      {/* Mandatory In-App Account Deletion Flow (App Store 5.1.1(v) & Google Play) */}
      <section className="space-y-3 rounded-[14px] border border-[#FECDCA] bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#B42318]">
          <Trash2 className="size-4" />
          Request Account Deletion
        </div>
        <p className="text-xs leading-relaxed text-[#4A5A58]">
          You may request permanent deletion of your Groundwork account and associated personal data at any time. Completed delivery &amp; payment audit records may be retained only as required by commercial and tax law. Requests are processed within 48 hours.
        </p>

        {submitted ? (
          <div role="status" className="rounded-[10px] border border-[#B9DDD7] bg-[#E6F3F1] p-3 text-xs font-bold text-[#122D2B]">
            Your account deletion request has been logged and you have been signed out. Our team will complete deletion within 48 hours and confirm by email.
          </div>
        ) : !session ? (
          <div className="text-xs text-[#4A5A58]">
            <Link to="/auth/login?next=/privacy" className="font-bold text-[#006B5E] underline">Sign in</Link> to submit an in-app account deletion request, or email{' '}
            <a href="mailto:support@tryjalla.com?subject=Account%20Deletion%20Request" className="font-bold text-[#006B5E] underline">
              support@tryjalla.com
            </a>.
          </div>
        ) : (
          <form onSubmit={e => void handleDeletionRequest(e)} className="space-y-2.5">
            {error && (
              <div role="alert" className="rounded-lg bg-[#FEF3F2] px-3 py-2 text-xs font-semibold text-[#B42318]">
                {error}
              </div>
            )}
            <textarea
              rows={2}
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="Optional reason for deleting your account"
              className="w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2 text-xs"
            />
            <input
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              placeholder="Type DELETE to confirm"
              className="w-full rounded-[10px] border border-[#FECDCA] px-3 py-2 text-xs font-bold"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#B42318] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#961d14] disabled:opacity-50"
            >
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              Submit Account Deletion Request
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
