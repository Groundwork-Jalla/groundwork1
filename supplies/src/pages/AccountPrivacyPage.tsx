import { useState } from 'react';
import { Link } from 'react-router';
import { Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useI18n } from '@/i18n';
import { supabase, MAIN_APP_URL } from '@/lib/supabase';

/**
 * Mandatory App Store (Guideline 5.1.1(v)) & Google Play Store (Data Safety)
 * Privacy Policy, Terms & In-App Account Deletion Request screen.
 */
export default function AccountPrivacyPage() {
  const { session, user, signOut } = useAuth();
  const { isFr } = useI18n();
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDeletionRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !user) return;
    const normalized = confirmText.trim().toUpperCase();
    if (normalized !== 'DELETE' && normalized !== 'SUPPRIMER') {
      setError(
        isFr
          ? 'Tapez SUPPRIMER (ou DELETE) pour confirmer votre demande de suppression.'
          : 'Type DELETE to confirm your account deletion request.',
      );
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
      setError(
        err instanceof Error
          ? err.message
          : (isFr
            ? 'Impossible d’envoyer la demande. Écrivez à support@tryjalla.com.'
            : 'Could not submit deletion request. Email support@tryjalla.com.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <div className="text-[10.5px] font-extrabold uppercase tracking-[0.65px] text-[#006B5E]">
          {isFr ? 'Légal, Confidentialité & Données' : 'Legal, Privacy & Data Safety'}
        </div>
        <h1 className="mt-0.5 text-[23px] font-extrabold tracking-[-0.5px] text-[#122D2B]">
          {isFr ? 'Confidentialité, Conditions & Compte' : 'Privacy, Terms & Account Controls'}
        </h1>
        <p className="mt-1 text-[12.5px] text-[#4A5A58]">
          {isFr
            ? 'Groundwork Supplies par Jalla connecte les fournisseurs agréés de matériaux aux chantiers vérifiés.'
            : 'Groundwork Supplies by Jalla connects verified construction material suppliers directly with Homeowners and Contractors.'}
        </p>
      </div>

      <section className="space-y-3 rounded-[14px] border border-[#E2E5E1] bg-white p-5 text-xs leading-relaxed text-[#4A5A58]">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#122D2B]">
          <ShieldCheck className="size-4 text-[#006B5E]" />
          {isFr ? 'Utilisation de vos données' : 'How Your Data Is Used'}
        </div>
        <p>
          <strong>{isFr ? 'Données de compte & KYB entreprise :' : 'Account & Business KYB Data:'}</strong>{' '}
          {isFr
            ? 'Nom, e-mail, téléphone, RCCM, NIU, photos du dépôt et RIB entreprise sont utilisés uniquement pour vérifier votre identité, activer votre vitrine fournisseur et documenter les livraisons.'
            : 'Name, email, phone number, and (for suppliers) RCCM, NIU, depot photos, and verified corporate bank/Mobile Money accounts are used solely to verify identity, display trusted supplier storefronts, and document material deliveries.'}
        </p>
        <p>
          <strong>{isFr ? 'Caméra & Photos :' : 'Camera & Photos:'}</strong>{' '}
          {isFr
            ? 'Utilisées uniquement lorsque vous capturez des photos du dépôt, factures commerciales ou preuves de déchargement sur chantier.'
            : 'Used only when you explicitly capture or attach transfer receipts, depot yard photos, signed waybills, or site offload delivery proof.'}
        </p>
        <p>
          <strong>{isFr ? 'Matériaux physiques & transparence :' : 'Physical Construction Supplies:'}</strong>{' '}
          {isFr
            ? 'Toutes les commandes portent sur des matériaux de construction livrés sur chantier avec vérification à 3 parties et 0 % de commission fournisseur.'
            : 'All orders cover physical construction materials delivered to site with 3-way delivery verification and 0% supplier commission.'}
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <a href={`${MAIN_APP_URL}/privacy`} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">
            {isFr ? 'Politique de confidentialité ↗' : 'Full Privacy Policy ↗'}
          </a>
          <a href={`${MAIN_APP_URL}/terms`} target="_blank" rel="noreferrer" className="font-bold text-[#006B5E] underline">
            {isFr ? 'Conditions d’utilisation ↗' : 'Terms of Service ↗'}
          </a>
          <a href="mailto:support@tryjalla.com" className="font-bold text-[#006B5E] underline">
            support@tryjalla.com
          </a>
        </div>
      </section>

      <section className="space-y-3 rounded-[14px] border border-[#FECDCA] bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#B42318]">
          <Trash2 className="size-4" />
          {isFr ? 'Demander la suppression du compte' : 'Request Account Deletion'}
        </div>
        <p className="text-xs leading-relaxed text-[#4A5A58]">
          {isFr
            ? 'Vous pouvez demander la suppression définitive de votre compte Groundwork et de vos données personnelles à tout moment. Les justificatifs fiscaux et de livraison peuvent être conservés selon la loi commerciale. Traitement sous 48h.'
            : 'You may request permanent deletion of your Groundwork account and associated personal data at any time. Completed delivery & payment audit records may be retained only as required by commercial and tax law. Requests are processed within 48 hours.'}
        </p>

        {submitted ? (
          <div role="status" className="rounded-[10px] border border-[#B9DDD7] bg-[#E6F3F1] p-3 text-xs font-bold text-[#122D2B]">
            {isFr
              ? 'Votre demande de suppression a été enregistrée et vous avez été déconnecté. Notre équipe confirmera par e-mail sous 48h.'
              : 'Your account deletion request has been logged and you have been signed out. Our team will complete deletion within 48 hours and confirm by email.'}
          </div>
        ) : !session ? (
          <div className="text-xs text-[#4A5A58]">
            <Link to="/auth/login?next=/privacy" className="font-bold text-[#006B5E] underline">
              {isFr ? 'Connectez-vous' : 'Sign in'}
            </Link>{' '}
            {isFr ? 'pour soumettre une demande dans l’app, ou écrivez à ' : 'to submit an in-app account deletion request, or email '}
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
              placeholder={isFr ? 'Raison facultative de la suppression' : 'Optional reason for deleting your account'}
              className="w-full rounded-[10px] border border-[#E2E5E1] px-3 py-2 text-xs"
            />
            <input
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              placeholder={isFr ? 'Tapez SUPPRIMER pour confirmer' : 'Type DELETE to confirm'}
              className="w-full rounded-[10px] border border-[#FECDCA] px-3 py-2 text-xs font-bold"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#B42318] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#961d14] disabled:opacity-50"
            >
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              {isFr ? 'Envoyer la demande de suppression' : 'Submit Account Deletion Request'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
