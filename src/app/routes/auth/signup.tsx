import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, HardHat, Home, Lock, Mail } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordStrength } from "@/components/ui/PasswordStrength";
import { isPasswordAcceptable } from "@/lib/auth/password-policy";
import { useLanguage, useT } from "@/lib/i18n";
import { normalisePhone, isValidPhone } from "@/lib/phone";
import { PhoneField } from "@/components/ui/PhoneField";
import { DEFAULT_COUNTRY_CODE } from "@/lib/countries";
import { rememberEmailRequest } from "@/lib/auth/last-email-request";
import { PENDING_REDIRECT } from "@/lib/auth/post-auth-path";
import { signupAccountType, signupMetadata, signupGoesToPartnerDoor,
         signupRoleExplicitlyChosen, isExistingAccount,
         type SignupAccountType, type SignupGender } from "@/lib/auth/signup-account";
import RoleSignup from "@/components/auth/RoleSignup";
import { GenderField } from "@/components/auth/GenderField";
import { PasswordField } from '@/components/ui/PasswordField';
import { projectAuthCallbackUrl, readProjectInvitation, rememberProjectInvitation, safeAuthReturn, withProjectInvitation } from '@/lib/auth/project-invitation';
import { useProjectInvitationRole } from '@/hooks/useProjectInvitationRole';
import { authCallbackOrigin, isNativeApp } from '@/lib/mobile/runtime';
import { translateAuthError } from '@/lib/auth/auth-error';

export default function Signup() {
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteToken    = searchParams.get("invite") ?? "";
  const inviteEmail    = searchParams.get("email")  ?? "";
  const invitationRole = useProjectInvitationRole(searchParams.toString());
  const isInviteFlow   = !!invitationRole.invitation;
  // The email is locked only when the invitation brought one (18 Nov testing). A homeowner
  // invitation (?share=) and a remembered invitation carry no address, and locking an empty
  // field left the invitee unable to type their own email at all. The server still checks
  // the address on acceptance; the lock was only ever a convenience.
  const emailLocked    = isInviteFlow && inviteEmail.trim() !== '';
  const accountType = signupAccountType(searchParams);
  const returnPath = safeAuthReturn(searchParams.get('redirect'));
  const loginPath = withProjectInvitation('/auth/login' + (returnPath ? `?redirect=${encodeURIComponent(returnPath)}` : ''), readProjectInvitation(searchParams.toString()));
  const isContractorSignup = isInviteFlow ? invitationRole.role === 'contractor' : accountType === 'contractor';
  // Independent contractors use the shared contractor signup form; invitations keep their project context here.
  const sendToPartnerDoor  = !isInviteFlow && signupGoesToPartnerDoor(searchParams);
  const t              = useT();
  const { lang }       = useLanguage();

  const [fullName,        setFullName]        = useState("");
  const [pendingRole,     setPendingRole]     = useState<SignupAccountType | null>(null);
  const [gender,          setGender]          = useState<SignupGender | "">("");
  const [phone,           setPhone]           = useState("");
  const [email,           setEmail]           = useState(inviteEmail);
  const [password,        setPassword]        = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error,           setError]           = useState<string | null>(null);
  const [submitting,      setSubmitting]      = useState(false);
  // True once the embedded contractor form has given way to "check your email". The
  // heading and the account-type buttons below are answers to a question already asked by then.
  const [roleFormSent,    setRoleFormSent]    = useState(false);
  const handleRoleFormSent = useCallback((sent: boolean) => setRoleFormSent(sent), []);
  const [submitted,       setSubmitted]       = useState(false);

  // Resend state. Confirmation mail is sent by Supabase Auth (not our Resend
  // templates), so when it goes missing the user has no other way to recover —
  // without this they are simply stuck on the "check your email" screen.
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [cooldown,  setCooldown]  = useState(0);

  // The rules live in lib/auth/password-policy.ts, shared with /auth/new-password —
  // which used to require only 8 characters, making the reset flow a way around this form.
  const passwordContext = { email, fullName };
  const passwordValid = isPasswordAcceptable(password, passwordContext);

  // Supabase rate-limits confirmation mail hard. A local cooldown makes that
  // visible up front rather than letting someone hammer the button into an
  // opaque server-side error.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function handleResend() {
    setResending(true);
    setResendMsg(null);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: projectAuthCallbackUrl(authCallbackOrigin(), searchParams.toString()) },
    });
    setResending(false);
    setResendMsg(error ? t('auth.signup.resendErr') : t('auth.signup.resentOk'));
    if (!error) setCooldown(60);
  }

  async function handleGoogleSignUp() {
    if (isNativeApp()) {
      const { data } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: "com.tryjalla.groundwork://auth/callback",
          skipBrowserRedirect: true,
        },
      });
      if (data?.url) window.open(data.url, "_blank", "noopener,noreferrer");
      return;
    }
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: projectAuthCallbackUrl(authCallbackOrigin(), searchParams.toString()) },
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (isInviteFlow && !invitationRole.role) { setError(t('invite.loadFailed')); return; }

    if (!passwordValid) {
      setError(t('auth.password.errRequirements'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('auth.password.errMismatch'));
      return;
    }

    if (!gender) {
      setError(lang === 'fr' ? 'Veuillez sélectionner votre genre.' : 'Please select your gender.');
      return;
    }

    // Normalised here, where the typed value still is. A number that cannot be placed is
    // refused now rather than stored as provider-ready data that is not — `handle_new_user`
    // would drop it silently and the person would believe we had it.
    const canonicalPhone = normalisePhone(phone, DEFAULT_COUNTRY_CODE);
    if (!isValidPhone(canonicalPhone)) {
      setError(t('auth.signup.phoneInvalid'));
      return;
    }

    // Persist invite token across the email-confirmation tab switch
    const invitation = readProjectInvitation(searchParams.toString());
    if (invitation) rememberProjectInvitation(invitation);

    // And the destination, for the same reason. Sign-up ends on "check your email", so the
    // session is established in a DIFFERENT tab via /auth/callback — a redirect held only in
    // this page's URL is gone by then. Same mechanism the invite already uses.
    const wanted = safeAuthReturn(searchParams.get("redirect"));
    try { if (wanted) localStorage.setItem(PENDING_REDIRECT, wanted); }
    catch { /* The auth return URL carries the destination without browser storage. */ }

    setSubmitting(true);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: signupMetadata(fullName, canonicalPhone, null, gender || null),
        emailRedirectTo: projectAuthCallbackUrl(authCallbackOrigin(), searchParams.toString()),
      },
    });
    setSubmitting(false);

    if (error) {
      setError(
        error.message && error.message !== "{}"
          ? translateAuthError(error.message, t)
          : t('auth.signup.errGeneric'),
      );
      return;
    }

    // Instant sign-in path (email confirmation disabled)
    if (data.session) {
      // Keep navigation relative so native Capacitor WebViews stay inside the local bundle.
      const callback = new URL(projectAuthCallbackUrl(authCallbackOrigin(), searchParams.toString()));
      window.location.href = `${callback.pathname}${callback.search}${callback.hash}`;
      return;
    }

    // Already registered. Supabase reports this as a success with no identities, so
    // without this the page says "check your email" for mail it will never send.
    if (isExistingAccount(data.user, data.session)) {
      setError(t('auth.signup.alreadyRegistered'));
      return;
    }

    // So /auth/callback can resend to this address if the link is spent, rather than
    // sending them somewhere generic.
    rememberEmailRequest('signup', email);
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand-light-grey">
          <Mail className="size-5 text-brand-near-black" />
        </div>
        <h1 className="font-sans text-2xl font-bold text-brand-near-black">{t('auth.signup.checkEmailTitle')}</h1>
        <p className="text-sm text-brand-mid-grey mt-2">
          {t('auth.signup.checkEmailBody', { email })}
        </p>
        {isInviteFlow && (
          <p className="text-xs text-brand-mid-grey mt-3 leading-relaxed">
            {t('auth.signup.checkEmailInvite')}
          </p>
        )}

        {/* Recovery path for a confirmation mail that never arrived */}
        <p className="text-xs text-brand-mid-grey mt-5 leading-relaxed">
          {t('auth.signup.noEmailPrompt')}{' '}
          {cooldown > 0 ? (
            <span className="text-brand-soft-grey">
              {t('auth.signup.resendWait', { s: cooldown })}
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="text-brand-near-black underline underline-offset-4 disabled:opacity-50"
            >
              {resending ? t('auth.signup.resending') : t('auth.signup.resendCta')}
            </button>
          )}
        </p>
        {resendMsg && (
          <p className="text-xs text-brand-mid-grey mt-2 leading-relaxed">{resendMsg}</p>
        )}

        <Link
          to={loginPath}
          className="inline-block mt-6 text-sm text-brand-near-black underline underline-offset-4"
        >
          {t('auth.signup.backToLogin')}
        </Link>
      </motion.div>
    );
  }

  const needsRoleStep = !isInviteFlow && !signupRoleExplicitlyChosen(searchParams);

  if (needsRoleStep) {
    const roleOptions: readonly {
      value: SignupAccountType;
      icon: typeof Home;
      title: string;
      description: string;
    }[] = [
      {
        value: 'homeowner',
        icon: Home,
        title: t('auth.signup.homeowner'),
        description: lang === 'fr'
          ? 'Je construis ou rénove un bien et je veux suivre les étapes, photos et paiements.'
          : 'I am building or renovating a property and want to track stages, photos, and payments.',
      },
      {
        value: 'contractor',
        icon: HardHat,
        title: t('auth.signup.contractor'),
        description: lang === 'fr'
          ? 'Je gère des chantiers et je veux partager des mises à jour, fixer les prix et collaborer avec mes clients.'
          : 'I manage construction sites and want to share updates, set stage prices, and collaborate with clients.',
      },
    ];

    const continueToForm = () => {
      if (!pendingRole) return;
      const next = new URLSearchParams(searchParams);
      next.set('role', pendingRole);
      setSearchParams(next);
      setError(null);
    };

    return (
      <div data-signup-step="role-select">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-green">
          {lang === 'fr' ? 'Étape 1 sur 2' : 'Step 1 of 2'}
        </p>
        <h1 className="mt-1.5 font-sans text-3xl font-bold text-brand-near-black dark:text-white">
          {lang === 'fr' ? 'Comment allez-vous utiliser Groundwork ?' : 'How will you use Groundwork?'}
        </h1>
        <p className="mt-2 text-sm text-brand-mid-grey">
          {lang === 'fr'
            ? 'Sélectionnez votre profil avant de créer votre compte.'
            : 'Choose your account type before filling in your details.'}
        </p>

        <div
          role="radiogroup"
          aria-label={t('auth.signup.accountType')}
          className="mt-6 space-y-3"
        >
          {roleOptions.map(opt => {
            const Icon = opt.icon;
            const selected = pendingRole === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                data-step1-role={opt.value}
                onClick={() => setPendingRole(opt.value)}
                className={`flex w-full items-start gap-3.5 rounded-xl border-2 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-green ${
                  selected
                    ? 'border-brand-green bg-brand-green/[0.06] dark:bg-brand-green/15'
                    : 'border-brand-border-grey bg-white hover:border-brand-green/60 dark:border-[#2c2c2c] dark:bg-[#1e1e1e] dark:hover:border-[#4e9e78]'
                }`}
              >
                <span
                  className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg ${
                    selected
                      ? 'bg-brand-green text-white'
                      : 'bg-brand-off-white text-brand-near-black dark:bg-[#2a2a2a] dark:text-white'
                  }`}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-brand-near-black dark:text-white">
                    {opt.title}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-brand-mid-grey">
                    {opt.description}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={`mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${
                    selected
                      ? 'border-brand-green bg-brand-green text-white'
                      : 'border-brand-border-grey dark:border-[#444]'
                  }`}
                >
                  {selected && <Check className="size-3 stroke-[3]" />}
                </span>
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          data-action="signup-step1-continue"
          disabled={!pendingRole}
          onClick={continueToForm}
          className="mt-6 w-full gap-2"
        >
          {pendingRole
            ? (lang === 'fr'
                ? `Continuer comme ${pendingRole === 'contractor' ? t('auth.signup.contractor') : t('auth.signup.homeowner')}`
                : `Continue as ${pendingRole === 'contractor' ? t('auth.signup.contractor') : t('auth.signup.homeowner')}`)
            : (lang === 'fr' ? 'Continuer' : 'Continue')}
          <ArrowRight className="size-4" aria-hidden />
        </Button>

        <p className="mt-8 text-center text-sm text-brand-mid-grey">
          {t('auth.signup.haveAccount')}{" "}
          <Link
            to={loginPath}
            className="text-brand-near-black underline underline-offset-4"
          >
            {t('auth.signup.logIn')}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div data-signup-step="details">
      {!roleFormSent && (
        <>
          {!isInviteFlow && !roleFormSent && (
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-green">
                {lang === 'fr' ? 'Étape 2 sur 2' : 'Step 2 of 2'}
              </p>
              <button
                type="button"
                data-action="change-account-type"
                disabled={submitting}
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete('role');
                  setPendingRole(null);
                  setSearchParams(next, { replace: true });
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-mid-grey underline underline-offset-4 hover:text-brand-near-black disabled:opacity-40 dark:hover:text-white"
              >
                <ArrowLeft className="size-3" aria-hidden />
                {lang === 'fr' ? 'Changer de profil' : 'Change account type'}
              </button>
            </div>
          )}
          <h1 className="font-sans text-3xl font-bold text-brand-near-black">
            {isInviteFlow ? t(invitationRole.role === 'client' ? 'projectLinks.clientSignup' : invitationRole.role === 'observer' ? 'projectLinks.observerSignup' : 'auth.signup.titleInvite') : isContractorSignup ? t('auth.signup.titleContractor') : t('auth.signup.title')}
          </h1>
          <p className="text-sm text-brand-mid-grey mt-2">
            {isInviteFlow ? t(invitationRole.role === 'client' ? 'projectLinks.clientSignIn' : invitationRole.role === 'observer' ? 'projectLinks.observerSignIn' : 'auth.signup.subtitleInvite') : isContractorSignup ? t('auth.signup.subtitleContractor') : t('auth.signup.subtitle')}
          </p>
        </>
      )}

      {isInviteFlow && (invitationRole.loading || invitationRole.failed) && <p role={invitationRole.failed ? 'alert' : 'status'} className="mt-3 text-sm text-brand-mid-grey">{t(invitationRole.failed ? 'invite.loadFailed' : 'common.loading')}
        {invitationRole.failed && <button type="button" onClick={invitationRole.retry} className="ml-2 underline">{t('common.retry')}</button>}</p>}

      {sendToPartnerDoor ? (
          /*
           * The contractor form, in place — Ruth's point 4: "it should simply load the
           * Signup Form on the same page. Not a redirect, Not a Pop up, Not a different
           * page opened."
           *
           * A contractor's account is still granted by `register_contractor_account`
           * (106) and not by the client form below, which is why this is a different
           * component rather than a different submit handler. What changed is where it
           * renders: this used to be a card pointing at /contractor-signup, so choosing
           * "contractor" cost a page load and landed somewhere that looked unrelated.
           *
           * RoleSignup works without a token. An applicant arrives from an acceptance
           * email carrying one; a contractor who found us on their own — most of them,
           * since outreach reaches contractors before clients — opens it bare.
           *
           * The account-type buttons stay above it, so choosing contractor is still reversible.
           *
           * It renders its own <form>, which is why it sits OUTSIDE this page's. Nested
           * forms are invalid HTML: React builds them anyway through the DOM, the inner
           * submit escapes as a native GET, and the page reloads to /auth/signup? with
           * the role parameter stripped and every field cleared. Reported from a live
           * onboarding call as "it takes us back to the beginning".
           */
        <RoleSignup role="contractor" embedded onSubmitted={handleRoleFormSent} />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 mt-8">
        <div className="space-y-1.5">
          <Label htmlFor="fullName">{t('auth.signup.fullName')}</Label>
          <Input
            id="fullName"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>

        <GenderField
          id="gender"
          value={gender}
          onChange={(v) => { setGender(v); setError(null); }}
        />

        {/* How Groundwork reaches them on WhatsApp — the channel the product actually uses
            to tell a contractor, verifier or client that something needs them. Stored
            canonical or not at all (102). */}
        <div className="space-y-1.5">
          <Label htmlFor="phone">{t('auth.signup.phone')}</Label>
          <PhoneField
            id="phone"
            required
            value={phone}
            onChange={(v) => { setPhone(v); setError(null); }}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email">{t('auth.signup.email')}</Label>
          {emailLocked ? (
            <div className="relative">
              <Input
                id="email"
                type="email"
                value={email}
                readOnly
                className="pr-8 bg-brand-off-white text-brand-mid-grey cursor-default"
              />
              <Lock className="absolute right-2.5 top-1/2 -translate-y-1/2 size-3.5 text-brand-mid-grey" />
            </div>
          ) : (
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">{t('auth.signup.password')}</Label>
          <PasswordField
            id="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <PasswordStrength password={password} context={passwordContext} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">{t('auth.signup.confirmPassword')}</Label>
          <PasswordField
            id="confirmPassword"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        {error && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-brand-near-black bg-brand-light-grey rounded-md px-3 py-2"
          >
            {error}
          </motion.p>
        )}

        <Button type="submit" disabled={submitting || (isInviteFlow && !invitationRole.role)} className="w-full">
          {submitting ? t('auth.signup.submitting') : t('auth.signup.submit')}
        </Button>
        </form>
      )}

      {!isContractorSignup && !sendToPartnerDoor && (
        <>
          <div className="flex items-center gap-3 my-6">
            <div className="h-px flex-1 bg-brand-border-grey" />
            <span className="text-xs text-brand-mid-grey">{t('common.or')}</span>
            <div className="h-px flex-1 bg-brand-border-grey" />
          </div>
          <Button variant="outline" className="w-full" onClick={handleGoogleSignUp}>
            {t('auth.signup.google')}
          </Button>
        </>
      )}

      <p className="text-center text-sm text-brand-mid-grey mt-8">
        {t('auth.signup.haveAccount')}{" "}
        <Link
          to={loginPath}
          className="text-brand-near-black underline underline-offset-4"
        >
          {t('auth.signup.logIn')}
        </Link>
      </p>
    </div>
  );
}
