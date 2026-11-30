import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { motion } from 'framer-motion';
import { Loader2, Mail } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordField } from '@/components/ui/PasswordField';
import { Label } from '@/components/ui/label';
import { PasswordStrength } from '@/components/ui/PasswordStrength';
import { isPasswordAcceptable } from '@/lib/auth/password-policy';
import { normalisePhone, isValidPhone } from '@/lib/phone';
import { PhoneField } from '@/components/ui/PhoneField';
import { DEFAULT_COUNTRY_CODE } from '@/lib/countries';
import { rememberEmailRequest } from '@/lib/auth/last-email-request';
import { signupMetadata, isExistingAccount, type SignupGender, type SignupIntent } from '@/lib/auth/signup-account';
import { GenderField } from '@/components/auth/GenderField';
import { getClaimPreview, rememberClaim, rememberContractorRegistration, registerContractorAccount } from '@/lib/supabase/contractor-claim';
import { getVerifierInvitePreview, rememberVerifierClaim, rememberVerifierRegistration, registerVerifierAccount } from '@/lib/supabase/verifier-claim';
import { useLanguage, useT, type TKey } from '@/lib/i18n';
import { useAuth } from '@/contexts/AuthContext';
import { authCallbackOrigin } from '@/lib/mobile/runtime';

// =========================================================
// The one front door for a contractor, and the one for a verifier.
//
// ── Why this is not /auth/signup ─────────────────────────────────────────────────────
// It used to be. An approved contractor was sent to `/auth/signup?email=…`, which greets
// them with a client's heading and an account-type radio they have already answered — so
// people who had just been accepted read it as the wrong page and stopped. This says
// "Sign up as a contractor" in the heading and on the button, and nothing else.
//
// ── Two kinds of contractor, one page ───────────────────────────────────────────────
// An APPLICANT arrives with a token from their acceptance email: the page greets them by
// name and the claim links their application and their published directory listing to the
// new account (100). A PARTNER — somebody Jalla already knows, who brings their own
// clients — has no application to accept and so no token to mail. They open this page
// bare and sign up; `register_contractor_account` grants the role (106).
//
// So for a contractor a missing token is a different person, not a refusal. For a
// VERIFIER it is still a refusal: their decision releases a stage payment, so that role is
// never self-served. `openWithoutInvite` below is the whole difference.
//
// What a partner does NOT get by signing up: any project (086 gates that on an accepted
// invite), a listing in the client-facing directory (033 is admin-write-only), or the
// ability to create a project. 106's header carries the rule that follows from this —
// a partner's client-onboarding must never be gated on the bare contractor role.
//
// ── Why the claim happens later ──────────────────────────────────────────────────────
// Sign-up ends on "check your email", and the session is established in a DIFFERENT tab
// by /auth/callback — which cannot see this page's URL. So the token is parked before
// they leave and the callback finishes the claim. They never press anything twice.
// =========================================================

export type SignupRole = 'contractor' | 'verifier';

interface Preview {
  fullName: string;
  email: string;
  claimed: boolean;
}

/**
 * Everything that differs between the two doors, in one place.
 *
 * Typed as one shape rather than left as a union of two: narrowing on
 * `cfg.openWithoutInvite` otherwise reduces `cfg` to `never` inside the refusal branch,
 * and the fields that branch reads disappear.
 */
interface DoorConfig {
  preview: (token: string) => Promise<Preview | null>;
  remember: (token: string) => void;
  /** Parked when they signed up with no invitation to claim. */
  rememberOpen: (() => void) | null;
  /** Grants the role to the signed-in account, for somebody who already has one. */
  registerNow: (() => Promise<void>) | null;
  /** Where that role's work lives. */
  surface: string;
  heading: TKey;
  intro: TKey;
  submit: TKey;
  noToken: TKey;
  noTokenHref: string | null;
  noTokenCta: TKey | null;
  openWithoutInvite: boolean;
  openIntro: TKey | null;
}

const CONFIG: Record<SignupRole, DoorConfig> = {
  contractor: {
    preview: (token: string): Promise<Preview | null> => getClaimPreview(token),
    remember: rememberClaim,
    rememberOpen: rememberContractorRegistration,
    registerNow: registerContractorAccount,
    surface: '/work',
    heading:  'auth.roleSignup.contractorHeading',
    intro:    'auth.roleSignup.contractorIntro',
    submit:   'auth.roleSignup.contractorSubmit',
    noToken:  'auth.roleSignup.contractorNoToken',
    // Unreachable for a contractor, since `openWithoutInvite` below means a missing token
    // shows the form rather than this refusal. Left null because the old apply-first
    // route it used to point at is no longer a door anyone is sent through.
    noTokenHref: null,
    noTokenCta:  null,
    /** A partner may sign up with nothing in the query (106). */
    openWithoutInvite: true,
    openIntro: 'auth.roleSignup.contractorOpenIntro',
  },
  verifier: {
    preview: (token: string): Promise<Preview | null> =>
      getVerifierInvitePreview(token).then(p => (p ? { ...p } : null)),
    remember: rememberVerifierClaim,
    rememberOpen: rememberVerifierRegistration,
    registerNow: registerVerifierAccount,
    surface: '/verifiers',
    heading:  'auth.roleSignup.verifierHeading',
    intro:    'auth.roleSignup.verifierIntro',
    submit:   'auth.roleSignup.verifierSubmit',
    noToken:  'auth.roleSignup.verifierNoToken',
    // No public application exists for verifiers, and inventing a link to one would be a
    // dead end. They are invited after an interview, so the honest answer is to say so.
    noTokenHref: null,
    noTokenCta:  null,
    // Open too, since 108. An invitation still greets them by name when we have one; a
    // verifier Jalla already knows can simply sign up. Either way the role shows an
    // empty /verifiers until an admin assigns them to something.
    openWithoutInvite: true,
    openIntro: 'auth.roleSignup.verifierOpenIntro',
  },
};

export default function RoleSignup({ role, embedded = false, onSubmitted }: {
  role: SignupRole;
  /**
   * Told when the form gives way to "check your email". Embedded, the host page draws
   * the heading and the Client/Contractor radio above this component, and both are
   * answers to a question that has already been asked by then — leaving them beside a
   * confirmation invites somebody to change their role after the account exists.
   */
  onSubmitted?: (submitted: boolean) => void;
  /**
   * Rendered inside another page rather than as its own.
   *
   * /auth/signup already carries a heading that switches to the contractor wording when
   * the contractor option is chosen, so the form's own heading would restate it. Only
   * the heading changes: the form, its validation and `register_contractor_account` are
   * the same, because this is the same door whichever page it is drawn on.
   */
  embedded?: boolean;
}) {
  const cfg = CONFIG[role];
  const t = useT();
  const { lang } = useLanguage();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') ?? '';

  const { session, isContractor, isVerifier, loading: authLoading } = useAuth();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checking, setChecking] = useState(true);
  const [adding, setAdding] = useState(false);

  // Does the signed-in account already hold this door's role?
  const alreadyHas = role === 'contractor' ? isContractor : isVerifier;

  /**
   * Add the role to the account somebody is already signed in with.
   *
   * The recovery path for the gap this page used to have: the role is granted by
   * /auth/callback from a localStorage marker, which is absent when the confirmation
   * mail is opened in a different browser. That left people with a real account, signed
   * in, holding no role and looking at client onboarding — and nothing in the product
   * could put it right. This calls the same open RPC the callback would have.
   */
  async function addToThisAccount() {
    if (!cfg.registerNow) return;
    setAdding(true); setError(null);
    try {
      await cfg.registerNow();
      window.location.href = cfg.surface;   // full load, so the new role is read fresh
    } catch {
      setError(t('auth.roleSignup.errAddFailed'));
      setAdding(false);
    }
  }

  const [fullName,        setFullName]        = useState('');
  const [gender,          setGender]          = useState<SignupGender | ''>('');
  const [email,           setEmail]           = useState('');
  const [phone,           setPhone]           = useState('');
  const [password,        setPassword]        = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error,           setError]           = useState<string | null>(null);
  const [submitting,      setSubmitting]      = useState(false);
  const [submitted,       setSubmitted]       = useState(false);
  useEffect(() => { onSubmitted?.(submitted); }, [submitted, onSubmitted]);

  // Who the link is for. Both previews are granted to anon precisely so this page can
  // name them before they have an account — a page that cannot reads as a phishing link.
  useEffect(() => {
    if (!token) { setChecking(false); return; }
    let alive = true;
    cfg.preview(token)
      .then(p => {
        if (!alive) return;
        setPreview(p);
        if (p) { setFullName(p.fullName); setEmail(p.email); }
      })
      .catch(() => { if (alive) setPreview(null); })
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [token, cfg]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) { setError(t('admin.provision.errName')); return; }
    if (!gender) { setError(lang === 'fr' ? 'Veuillez sélectionner votre genre.' : 'Please select your gender.'); return; }
    if (!isPasswordAcceptable(password)) { setError(t('auth.password.errRequirements')); return; }
    if (password !== confirmPassword)    { setError(t('auth.password.errMismatch')); return; }

    // Normalised here, where the typed value still is: `handle_new_user` (102) stores a
    // number only when it is already E.164 and drops anything else silently, so a number
    // that cannot be placed is refused now rather than believed to be on file.
    const canonicalPhone = normalisePhone(phone, DEFAULT_COUNTRY_CODE);
    if (!isValidPhone(canonicalPhone)) { setError(t('auth.signup.phoneInvalid')); return; }

    // Parked BEFORE signUp: the confirmation lands in another tab, and /auth/callback is
    // what turns this account into a contractor or a verifier.
    //
    // An invitation is claimed; a partner with none is registered. Both happen in the
    // callback, so neither is something this page's success depends on.
    if (preview) cfg.remember(token);
    else if (cfg.openWithoutInvite) cfg.rememberOpen?.();

    setSubmitting(true);
    const { data, error: signUpErr } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        // The role is granted by /auth/callback, which runs in whatever browser opens
        // the confirmation mail. The localStorage marker below is absent when that is a
        // different browser, so the door is recorded on the account as well — see
        // signupMetadata. Without it they land in client onboarding holding no role.
        data: signupMetadata(fullName.trim(), canonicalPhone, role as SignupIntent, gender || null),
        emailRedirectTo: `${authCallbackOrigin()}/auth/callback`,
      },
    });
    setSubmitting(false);

    if (signUpErr) {
      setError(signUpErr.message && signUpErr.message !== '{}'
        ? signUpErr.message
        : t('auth.signup.errGeneric'));
      return;
    }

    // Instant sign-in path (email confirmation disabled on the project).
    if (data.session) { window.location.href = '/auth/callback'; return; }

    // Already registered — see isExistingAccount. This is the path the Cambuild
    // contractor was on: a confirmed account from 22 October, and two silent retries.
    if (isExistingAccount(data.user, data.session)) {
      setError(t('auth.signup.alreadyRegistered'));
      return;
    }

    rememberEmailRequest('signup', email.trim());
    setSubmitted(true);
  }

  // ── Already signed in ──
  // Signing up again would make a second account, which is never what they want. Either
  // they already have this role, or one click adds it.
  if (!authLoading && session) {
    return (
      <div className="text-center">
        <h1 className="font-sans text-2xl font-bold text-brand-near-black">{t(cfg.heading)}</h1>
        {alreadyHas ? (
          <>
            <p className="mt-3 text-sm leading-relaxed text-brand-mid-grey">{t('auth.roleSignup.alreadyHave')}</p>
            <Link
              to={cfg.surface}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-brand-green px-5 py-2.5 text-sm font-semibold text-white"
            >
              {t('auth.roleSignup.goToWork')}
            </Link>
          </>
        ) : (
          <>
            <p className="mt-3 text-sm leading-relaxed text-brand-mid-grey">
              {t('auth.roleSignup.signedInAs', { email: session.user?.email ?? '' })}
            </p>
            <Button onClick={addToThisAccount} disabled={adding} className="mt-6">
              {adding
                ? <><Loader2 className="mr-2 size-4 animate-spin" />{t('auth.signup.submitting')}</>
                : t(cfg.submit)}
            </Button>
            {error && <p role="alert" className="mt-3 text-sm text-brand-near-black">{error}</p>}
            <p className="mt-4 text-xs text-brand-mid-grey">{t('auth.roleSignup.addsToExisting')}</p>
          </>
        )}
      </div>
    );
  }

  if (checking) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="size-5 animate-spin text-brand-mid-grey" />
      </div>
    );
  }

  // ── No token, a bad one, or a withdrawn one ──
  // For a verifier this is the end of the road. For a contractor it is a partner arriving
  // at the bare URL, so the form is shown below instead.
  //
  // Deliberately the same screen for all three cases: distinguishing them would turn this
  // page into a way to test whether a token is real.
  if (!preview && !cfg.openWithoutInvite) {
    return (
      <div className="text-center">
        <h1 className="font-sans text-2xl font-bold text-brand-near-black">{t(cfg.heading)}</h1>
        <p className="mt-3 text-sm leading-relaxed text-brand-mid-grey">{t(cfg.noToken)}</p>
        {cfg.noTokenHref && cfg.noTokenCta && (
          <Link
            to={cfg.noTokenHref}
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-brand-green px-5 py-2.5 text-sm font-semibold text-white"
          >
            {t(cfg.noTokenCta)}
          </Link>
        )}
        <p className="mt-6 text-sm text-brand-mid-grey">
          {t('auth.roleSignup.haveAccount')}{' '}
          <Link to="/auth/login" className="text-brand-near-black underline underline-offset-4">
            {t('auth.login.submit')}
          </Link>
        </p>
      </div>
    );
  }

  // ── Already spent ──
  // The account exists; the thing to do is sign in, not make a second one.
  if (preview?.claimed) {
    return (
      <div className="text-center">
        <h1 className="font-sans text-2xl font-bold text-brand-near-black">{t('auth.roleSignup.claimedTitle')}</h1>
        <p className="mt-3 text-sm leading-relaxed text-brand-mid-grey">{t('auth.roleSignup.claimedBody')}</p>
        <Link
          to="/auth/login"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-brand-green px-5 py-2.5 text-sm font-semibold text-white"
        >
          {t('auth.login.submit')}
        </Link>
      </div>
    );
  }

  if (submitted) {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand-light-grey">
          <Mail className="size-5 text-brand-near-black" />
        </div>
        <h1 className="font-sans text-2xl font-bold text-brand-near-black">{t('auth.signup.checkEmailTitle')}</h1>
        <p className="mt-3 text-sm leading-relaxed text-brand-mid-grey">
          {t('auth.roleSignup.checkEmailBody', { email: email.trim() })}
        </p>
      </motion.div>
    );
  }

  return (
    <div>
      {!embedded && (
        <>
          <h1 className="font-sans text-2xl font-bold text-brand-near-black">{t(cfg.heading)}</h1>
          <p className="mt-2 text-sm leading-relaxed text-brand-mid-grey">
            {preview
              ? t(cfg.intro, { name: preview.fullName.trim().split(' ')[0] || preview.fullName })
              : t(cfg.openIntro ?? cfg.intro)}
          </p>
        </>
      )}

      {/* `mt-8` in both cases. Standalone it separates the form from this component's
          own heading; embedded on /auth/signup it separates it from the host page's
          role radio — the same gap the client form there carries, so switching between
          Client and Contractor does not move the fields. */}
      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="fullName">{t('auth.signup.fullName')}</Label>
          <Input id="fullName" autoComplete="name" value={fullName}
            onChange={e => setFullName(e.target.value)} />
        </div>

        <GenderField
          id="role-gender"
          value={gender}
          onChange={v => { setGender(v); setError(null); }}
        />

        <div className="space-y-1.5">
          <Label htmlFor="email">{t('auth.signup.email')}</Label>
          <Input id="email" type="email" autoComplete="email" value={email}
            onChange={e => setEmail(e.target.value)} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="phone">{t('auth.signup.phone')}</Label>
          {/* The country is picked, not assumed. A partner running their firm from Paris
              used to have their number silently prefixed +237 — a number reaching
              nobody, on the account we then use to contact them. */}
          <PhoneField id="phone" value={phone} onChange={setPhone} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">{t('auth.signup.password')}</Label>
          <PasswordField id="password" autoComplete="new-password" value={password}
            onChange={e => setPassword(e.target.value)} />
          <PasswordStrength password={password} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">{t('auth.signup.confirmPassword')}</Label>
          <PasswordField id="confirmPassword" autoComplete="new-password" value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)} />
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-brand-border-grey bg-brand-off-white px-4 py-3 text-sm text-brand-near-black">
            {error}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting
            ? <><Loader2 className="mr-2 size-4 animate-spin" />{t('auth.signup.submitting')}</>
            : t(cfg.submit)}
        </Button>
      </form>

      {/* The host page carries this when embedded; two of them read as a mistake, and
          Ruth reported exactly that. */}
      {!embedded && (
        <p className="mt-8 text-center text-sm text-brand-mid-grey">
          {t('auth.roleSignup.haveAccount')}{' '}
          <Link to="/auth/login" className="text-brand-near-black underline underline-offset-4">
            {t('auth.login.submit')}
          </Link>
        </p>
      )}
    </div>
  );
}
