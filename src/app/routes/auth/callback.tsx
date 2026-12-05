import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { EmailOtpType, Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { claimContractorAccount, takeRememberedClaim, registerContractorAccount, takeRememberedContractorRegistration } from "@/lib/supabase/contractor-claim";
import { claimVerifierAccount, takeRememberedVerifierClaim, registerVerifierAccount, takeRememberedVerifierRegistration } from "@/lib/supabase/verifier-claim";
import { holdsVerifierRole, holdsContractorAccess } from '@/lib/auth/roles';
import { postAuthPath, PENDING_REDIRECT } from "@/lib/auth/post-auth-path";
import { MfaChallenge } from "@/components/auth/MfaChallenge";
import { requiredFactor, type RequiredFactor } from "@/lib/auth/mfa";
import { mustChangePassword, FORCED_PASSWORD_PATH } from "@/lib/auth/provisioned";
import { INVITED_PASSWORD_PATH, passwordSetupPathForLink } from "@/lib/auth/password-setup-link";
import { signupIntentOf } from "@/lib/auth/signup-account";
import { completeProjectInvitation } from '@/lib/auth/complete-project-invitation';
import { authCallbackOrigin, isNativeApp } from '@/lib/mobile/runtime';
import { translateAuthError } from '@/lib/auth/auth-error';
import {
  projectAuthCallbackUrl, projectInvitationError, projectInvitationPath, readProjectInvitation,
  rememberProjectInvitation, safeAuthReturn, withProjectInvitation,
} from '@/lib/auth/project-invitation';
import { googleWithoutPassword, passwordPromptDismissed, syncEmailChangeToCrm } from "@/lib/auth/account-security";
import { trackEvent } from "@/lib/analytics";
import { useT } from "@/lib/i18n";
import {
  forgetEmailRequest, readEmailRequest, rememberEmailRequest, type AuthEmailFlow,
} from "@/lib/auth/last-email-request";

/**
 * Wait for the session the client is establishing from the URL.
 *
 * The Supabase client is configured with `detectSessionInUrl: true`, so it
 * exchanges the `?code=` itself as soon as this page loads. This page must NOT
 * call exchangeCodeForSession as well: whichever call lands second finds the
 * PKCE verifier already consumed and deleted, and fails with "code verifier not
 * found in storage" — even though the sign-in actually succeeded and the user
 * was created. That double-exchange is what produced the spurious error page.
 *
 * So: observe, don't exchange. Resolve as soon as a session exists, and give up
 * after a timeout rather than hanging on a code that was genuinely rejected.
 */
function waitForSession(timeoutMs = 15000) {
  return new Promise<Session | null>(resolve => {
    let settled = false;
    let unsub: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;

    const finish = (session: Session | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsub?.();
      resolve(session);
    };

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) finish(session);
    });
    unsub = () => data.subscription.unsubscribe();

    // The exchange may already have completed before this listener attached.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) finish(session);
    });

    timer = setTimeout(() => finish(null), timeoutMs);
  });
}

/**
 * A `token_hash` link is device-independent, and that is the whole point of it.
 *
 * The client runs the PKCE flow, which stores a code verifier in the localStorage of
 * whichever browser called signUp(). A `?code=` link can therefore only be completed in
 * that same browser. Signing up on a laptop and confirming from the phone — an ordinary
 * thing to do, since that is where email is — leaves the phone with no verifier, the
 * exchange fails, and the page says the link expired when it is perfectly good.
 *
 * verifyOtp needs no verifier, so it works wherever the mail is opened. It only runs if
 * the Supabase email template has been switched to send `token_hash`; see the note in
 * docs/. Until then these links keep arriving as `?code=` and fall through below.
 */
const OTP_TYPES: EmailOtpType[] = ['signup', 'invite', 'magiclink', 'recovery', 'email_change'];

function otpType(raw: string | null): EmailOtpType | null {
  return OTP_TYPES.includes(raw as EmailOtpType) ? (raw as EmailOtpType) : null;
}

export default function AuthCallback() {
  const navigate = useNavigate();
  const { syncSession } = useAuth();
  const t = useT();
  const [unavailableInvitation, setUnavailableInvitation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  // What this browser last asked for. A `?code=` link carries no `type`, so without this
  // a spent reset and a spent signup are indistinguishable — which is how a password
  // reset came to offer "confirm your email" and land on the signup page.
  const [pending] = useState(() => readEmailRequest());
  const [invitation] = useState(() => readProjectInvitation(
    typeof window === 'undefined' ? '' : window.location.search));
  useEffect(() => { if (invitation) rememberProjectInvitation(invitation); }, [invitation]);
  // Retain invite/recovery intent while Supabase consumes the URL and while MFA runs.
  const [passwordSetupPath] = useState(() => typeof window === 'undefined' ? null
    : passwordSetupPathForLink(window.location.search, window.location.hash, pending?.flow));
  const [resend, setResend] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  // Google sign-in lands here rather than on /auth/login, so without this the OAuth
  // button would be a way straight past a second factor the account has enabled.
  const [mfaFactor, setMfaFactor] = useState<RequiredFactor>('none');

  async function resendLink(flow: AuthEmailFlow, email: string) {
    setResend('sending');
    const origin = authCallbackOrigin();
    // `?flow=recovery` has to survive the resend. Without it the replacement link comes
    // back indistinguishable from a sign-in, and the only thing left to identify it is the
    // localStorage record — which this same page clears as soon as a recovery link
    // succeeds, and which is absent entirely if the new link is opened on another device.
    // The first link carried the marker (reset-password.tsx); so must the second.
    const { error: sendError } = flow === 'recovery'
      ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?flow=recovery` })
      : await supabase.auth.resend({ type: 'signup', email, options: {
          emailRedirectTo: projectAuthCallbackUrl(origin, window.location.search),
        } });
    // Re-stamp the record too, so the 24h window runs from this link rather than the
    // dead one it replaces.
    if (!sendError) rememberEmailRequest(flow, email);
    setResend(sendError ? 'failed' : 'sent');
  }


  useEffect(() => {
    async function run() {
      const params = new URLSearchParams(window.location.search);

      // Supabase reports a rejected token or a provider refusal by redirecting here with
      // the reason attached, rather than by failing an exchange — surface it rather than
      // waiting for a session that is never coming. It arrives in the query on the PKCE
      // flow and in the fragment on the implicit one, and only the query was being read,
      // so an implicit-flow failure silently became a redirect to the login page.
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const authError = params.get("error_description") ?? params.get("error")
        ?? hash.get("error_description") ?? hash.get("error");
      if (authError) {
        setError(translateAuthError(authError, t));
        // otp_expired is the one we can actually act on: the link was single-use and is
        // now spent, so the way out is a fresh email, not a login they cannot complete.
        setExpired((params.get("error_code") ?? hash.get("error_code")) === "otp_expired");
        return;
      }

      const tokenHash = params.get("token_hash");
      const type = otpType(params.get("type"));
      const code = params.get("code");
      const hasCode = !!code;
      const hasHashToken = hash.has("access_token") || hash.has("refresh_token");

      // Whether this is a password reset is decided in continueAfterAuth, from three
      // sources — `type=recovery` on the token_hash link, our own `flow=recovery` marker
      // on redirectTo, and what this browser last asked for. Only the first is something
      // Supabase sends, and it does NOT send it on the PKCE path: beta testing on
      // 25 Aug 2026 found a reset link arriving as `?code=` with no `type` at all, so the
      // user was signed in and sent to onboarding with their old password intact.
      let session: Session | null = null;

      if (tokenHash && type) {
        // Supabase's own message is accurate here — it distinguishes a genuinely
        // expired or already-used token from a malformed one — so surface it rather
        // than replacing it with a guess.
        const { data, error: otpError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash, type,
        });
        if (otpError) {
          setError(translateAuthError(otpError.message, t));
          setExpired(otpError.code === 'otp_expired');
          return;
        }
        session = data.session;
      } else if (hasCode || hasHashToken) {
        if (hasCode && code && isNativeApp()) {
          // On a warm Capacitor WebView, `appUrlOpen` navigates here without reloading
          // the page, so `detectSessionInUrl` never saw `?code=`. Wait briefly for any
          // cold-start exchange first, then exchange explicitly if still signed out.
          session = await waitForSession(800);
          if (!session) {
            const { data } = await supabase.auth.exchangeCodeForSession(code);
            session = data.session ?? null;
          }
        } else {
          session = await waitForSession();
        }
      } else {
        // detectSessionInUrl can strip ?code= from the URL before this effect runs
        // while the PKCE exchange is still in flight; wait briefly instead of bouncing
        // straight back to /auth/login on an immediate null getSession().
        session = await waitForSession(3000);
      }

      if (!session) {
        // Reached only on the `?code=` path. The two ways to get here are a link that
        // really has expired and a link opened in a different browser from the one that
        // started sign-up, and the client cannot tell them apart — the verifier is
        // simply absent either way. So say what is true of both and give them the move
        // that works: go back and sign in.
        if (hasCode) { setError(t('auth.callback.wrongDevice')); return; }
        navigate(withProjectInvitation('/auth/login', invitation), { replace: true });
        return;
      }

      syncSession?.(session);

      // A recovery link proves control of the mailbox, not knowledge of the password —
      // so it must end at "set a new one", never at the dashboard. Routing it like a
      // normal sign-in is what made "Forgot password?" silently a no-op.
      //
      // Cleared here rather than in new-password.tsx: the remembered request is now one
      // of the signals above, so leaving it set would send this browser's NEXT sign-up
      // confirmation to the password form too.
      // ── The second factor comes before ANYTHING that acts on the identity ──────────
      //
      // Above this line the session exists but may still be at aal1. Below it, three
      // things happen that must not run on a half-authenticated session:
      //
      //   · the recovery branch, which lets someone SET A NEW PASSWORD. Skipping the
      //     factor here would make "forgot password" the way around 2FA entirely — take
      //     the mailbox, take the account. That is the hole 2FA exists to close, so a
      //     reset on a 2FA account asks for the code too. Someone who has lost both the
      //     password and the authenticator is locked out, which is what the "lost your
      //     device" line on the challenge screen is for.
      //   · accepting an invite, which writes a real membership row.
      //   · is_admin(), which decides whether they land in the admin panel.
      const factor = await requiredFactor();
      if (factor !== 'none') { setMfaFactor(factor); return; }

      await continueAfterAuth(session);
    }

    void run().catch(() => setError(t('errors.generic')));
  }, [navigate, t]);

  /**
   * Everything after the identity is fully proven: recovery, then invite, then routing.
   *
   * Reached directly when the account has no second factor, and from the MFA form once
   * the code has been accepted — so the two paths cannot drift.
   */
  /**
   * Leave for a surface whose shell checks a role we just granted.
   *
   * A full page load, NOT `navigate()`. AuthContext resolves `isContractor` /
   * `isVerifier` once, when the session is established — which is BEFORE any of the
   * grants below run. A client-side navigation keeps that stale answer, so `/work` and
   * `/verifiers` both read "not allowed" and bounce to `/dashboard`:
   *
   *     work/_layout.tsx:  if (resolved && !allowed) navigate('/dashboard')
   *
   * That is why signing up as a contractor landed on the client dashboard. Reloading
   * makes the context re-read the roles that now exist. It costs one page load, once,
   * on the single occasion a person gains a role.
   */
  function leaveForRoleSurface(path: string): void {
    window.location.href = path;
  }

  async function continueAfterAuth(session: Session) {
    const params = new URLSearchParams(window.location.search);

    // The email-change confirmation lands here. The CRM must follow the new address —
    // the database has queued that already; this is the attempt that makes it immediate.
    // Fire-and-forget on purpose: the person is signing in, not waiting on GoHighLevel.
    if (params.get('type') === 'email_change' || params.get('flow') === 'email_change') {
      void syncEmailChangeToCrm();
    }
    // Invited clients have no shared password: they must choose their own before app
    // access. Recovery links likewise end at the password form after MFA. Clear the
    // remembered request so it cannot affect the browser's next confirmation link.
    if (passwordSetupPath) {
      forgetEmailRequest();
      navigate(withProjectInvitation(passwordSetupPath, invitation), { replace: true });
      return;
    }

    // A provisioned account arriving by any other link (magic link, an old invite) still
    // owes the password change the admin's handover started. Recovery, above, is how it
    // is paid, so that path is not gated.
    if (await mustChangePassword(session.user.id)) {
      navigate(withProjectInvitation(FORCED_PASSWORD_PATH, invitation), { replace: true });
      return;
    }

    // Signed in with Google and never made a password: ask now, while the session is
    // live and setting one is a single step. "Not now" is honoured for this browser
    // session; the dashboard keeps a standing reminder until it is done.
    if (googleWithoutPassword(session.user) && !passwordPromptDismissed(session.user.id)) {
      navigate(withProjectInvitation('/auth/new-password?reason=google', invitation), { replace: true });
      return;
    }

    // The invitation being accepted takes precedence over an older account claim.
    if (invitation) {
      try {
        const path = await completeProjectInvitation(invitation);
        leaveForRoleSurface(path);
        return;
      } catch (err) {
        setUnavailableInvitation(projectInvitationError(err) === 'projectLinks.unavailable');
        setError(t(projectInvitationError(err)));
        return;
      }
    }

    // An approved applicant finishes an account claim when no project invitation
    // is taking them directly to a build.
    const claim = takeRememberedClaim();
    if (claim) {
      try {
        await claimContractorAccount(claim);
        leaveForRoleSurface("/work");
        return;
      } catch {
        // Used, revoked or claimed by someone else — fall through to normal routing
        // rather than stranding them on a dead page.
      }
    }

    // A partner who signed up at the bare /contractor-signup has no invitation to claim,
    // so the role is granted here instead (106). Checked after the claim above, which is
    // the richer path: an applicant's claim also links their application and their
    // published directory listing, and only one of the two markers is ever parked.
    //
    // The marker is parked in localStorage by the signup page, so it is ABSENT whenever
    // the confirmation mail is opened in a different browser from the one that signed up
    // — a laptop/phone split, a private window, blocked storage. Before the account also
    // carried the door, that dropped the person into CLIENT onboarding holding no role,
    // which read as "it signed me up as the wrong thing". `signup_intent` is the
    // durable half; the marker stays because it is the only signal when an existing
    // account signs up again at a role door.
    const intent = signupIntentOf(session.user?.user_metadata?.signup_intent);
    if (takeRememberedContractorRegistration() || intent === 'contractor') {
      try {
        await registerContractorAccount();
        leaveForRoleSurface("/work");
        return;
      } catch (err) {
        // Falling through silently is what made Philip's report unreadable: the person
        // lands in CLIENT onboarding with no role and nothing said, which looks exactly
        // like the product signing them up as the wrong thing. Say it, and send them
        // somewhere they can put it right — /contractor-signup offers to add the role to the
        // account they are now signed in with.
        console.error('[callback] contractor role was not granted:', err);
        setError(t('auth.callback.roleNotGranted'));
        navigate('/contractor-signup', { replace: true });
        return;
      } finally { /* nothing to undo: the account exists either way */ }
    }

    // An invited verifier finishes theirs the same way (105). Taken separately from the
    // contractor claim, and both are attempted: someone can be an approved contractor and
    // an invited verifier, and silently dropping one would look like an invitation that
    // never worked. The contractor claim lands them on /work, so this only reaches
    // /verifiers when that one was absent or spent.
    const verifierClaim = takeRememberedVerifierClaim();
    if (verifierClaim) {
      try {
        await claimVerifierAccount(verifierClaim);
        leaveForRoleSurface("/verifiers");
        return;
      } catch {
        // Same fall-through, same reason.
      }
    }

    const onboardingComplete = !!session.user?.user_metadata?.onboarding_complete;
    if (!onboardingComplete) trackEvent('signup_complete');
    const { data: isAdmin } = await supabase.rpc('is_admin');
    const [isVerifier, isContractor] = await Promise.all([
      holdsVerifierRole(session?.user?.id),
      holdsContractorAccess(session?.user?.id),
    ]);
    // Where they were trying to go before they were asked to sign up, parked by signup.tsx
    // because this runs in a different tab. Taken once and cleared, so a stale value cannot
    // hijack an unrelated sign-in later; postAuthPath re-checks it is a safe internal path.
    let wanted = safeAuthReturn(params.get('redirect'));
    try {
      const stored = localStorage.getItem(PENDING_REDIRECT);
      if (stored) localStorage.removeItem(PENDING_REDIRECT);
      wanted ??= safeAuthReturn(stored);
    } catch { /* private mode: no parked redirect, land on the role's own surface */ }

    // An engineer who signed up at the bare /verifier-signup has no invitation to claim,
    // so the role is granted here instead (108). After the claim above, which is the
    // richer path; only one of the two markers is ever parked.
    if (takeRememberedVerifierRegistration() || intent === 'verifier') {
      try {
        await registerVerifierAccount();
        leaveForRoleSurface("/verifiers");
        return;
      } catch (err) {
        // Falling through silently is what made Philip's report unreadable: the person
        // lands in CLIENT onboarding with no role and nothing said, which looks exactly
        // like the product signing them up as the wrong thing. Say it, and send them
        // somewhere they can put it right — /verifier-signup offers to add the role to the
        // account they are now signed in with.
        console.error('[callback] verifier role was not granted:', err);
        setError(t('auth.callback.roleNotGranted'));
        navigate('/verifier-signup', { replace: true });
        return;
      } finally {
        // They are signed in and the account exists; a role that did not land is a
        // support question, not a reason to strand them here.
      }
    }

    syncSession?.(session);
    navigate(postAuthPath({ isAdmin: isAdmin === true, isVerifier, isContractor, onboardingComplete, redirect: wanted }), { replace: true });
  }

  async function afterMfa() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { navigate('/auth/login', { replace: true }); return; }
    setMfaFactor('none');
    await continueAfterAuth(session).catch(() => setError(t('errors.generic')));
  }

  if (mfaFactor !== 'none') {
    return (
      <MfaChallenge
        factor={mfaFactor}
        onVerified={afterMfa}
        onCancel={() => navigate(withProjectInvitation('/auth/login', invitation), { replace: true })}
      />
    );
  }

  if (error) {
    return (
      <div className="text-center">
        <h1 className="font-sans text-2xl font-bold text-brand-near-black">
          {t('auth.callback.errorTitle')}
        </h1>
        <p className="text-sm text-brand-mid-grey mt-2">{expired ? t('auth.callback.expired') : error}</p>
        <div className="mt-6 flex flex-col items-center gap-3">
          {invitation && (
            <Link to={projectInvitationPath(invitation)} className="text-sm font-medium underline underline-offset-4">
              {t(invitation.kind === 'viewer' ? 'share.accept' : 'invite.accept')}
            </Link>
          )}
          {/* A spent link used to leave only "Back to login", which is a dead end: they
              cannot log in until the link's job is done. Resend for real where we know
              the address, and send them to the right form where we do not — never to
              signup for someone who was resetting a password. */}
          {pending && passwordSetupPath !== INVITED_PASSWORD_PATH && resend !== 'sent' && (
            <button
              type="button"
              disabled={resend === 'sending'}
              onClick={() => resendLink(pending.flow, pending.email)}
              className="text-sm font-medium text-brand-near-black underline underline-offset-4 disabled:opacity-50"
            >
              {resend === 'sending'
                ? t('auth.callback.resending')
                : t(pending.flow === 'recovery' ? 'auth.callback.resendReset' : 'auth.callback.resendConfirm',
                    { email: pending.email })}
            </button>
          )}
          {resend === 'sent' && (
            <p className="text-sm text-brand-near-black">
              {t('auth.callback.resent', { email: pending?.email ?? '' })}
            </p>
          )}
          {resend === 'failed' && (
            <p className="text-sm text-state-alert">{t('auth.callback.resendFailed')}</p>
          )}
          {(passwordSetupPath || (expired && !pending)) && (
            <Link
              to="/auth/reset-password"
              className="text-sm font-medium text-brand-near-black underline underline-offset-4"
            >
              {t('auth.newPassword.requestNew')}
            </Link>
          )}
          <Link
            to={withProjectInvitation('/auth/login', unavailableInvitation ? null : invitation)}
            className="text-sm text-brand-mid-grey underline underline-offset-4"
          >
            {t('auth.callback.backToLogin')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="text-center text-sm text-brand-mid-grey">{t('auth.callback.signingIn')}</div>
  );
}
