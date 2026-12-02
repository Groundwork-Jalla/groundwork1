// =========================================================
// What kind of account the signup page is creating.
//
// This decides WORDING, never privilege. An earlier draft put
// `{ account_type: 'contractor', role: 'contractor' }` into the signup metadata and had a
// trigger on `auth.users` read it back — but `options.data` in signUp() is set by the
// browser, so that let anyone grant themselves the contractor role.
//
// The rule now (100): contractor standing is earned by an application an admin accepted,
// and claimed with a token we emailed. Nothing a visitor types can confer it.
// =========================================================

export type SignupAccountType = 'homeowner' | 'contractor';

/**
 * Which copy the page shows.
 *
 * `?invite=` means a client has invited them to a project, so the page addresses a
 * contractor — their standing still comes from accepting that invite, not from here.
 * `?role=contractor` is the radio, which leads to the application form rather than an
 * account (see CONTRACTOR_SIGNUP_PATH).
 */
export function signupAccountType(params: URLSearchParams): SignupAccountType {
  return params.get('invite') || params.get('role') === 'contractor'
    ? 'contractor' : 'homeowner';
}

/**
 * Whether the visitor has already explicitly chosen Homeowner or Contractor
 * (via `?role=homeowner`, `?role=contractor`, or a project invitation link).
 * When false, `/auth/signup` presents Step 1 ("Homeowner or Contractor?")
 * before revealing any form fields so contractors stop accidentally creating
 * Homeowner accounts.
 */
export function signupRoleExplicitlyChosen(params: URLSearchParams): boolean {
  if (params.get('invite') || params.get('share')) return true;
  const role = params.get('role');
  return role === 'homeowner' || role === 'contractor';
}

/**
 * Everything stored on the new account.
 *
 * A name, and a phone number when one was given. Deliberately nothing else: any
 * role-shaped key here would be a value the browser chose, and no trigger, policy or view
 * may ever read one.
 *
 * ── Why a phone number is not the same risk ──────────────────────────────────────────
 * The warning above is about PRIVILEGE. A phone number confers none: the worst a liar
 * achieves is their own profile carrying somebody else's number, which is exactly what
 * `/profile` has always allowed any signed-in person to do. It is a contact detail the
 * account holder asserts about themselves, and `handle_new_user` (102) stores it only when
 * it is already E.164 — an unusable number is dropped rather than kept as one that looks
 * reachable.
 *
 * Normalisation happens at the call site, with `normalisePhone` and the country in hand.
 * This function does not clean up its input; it passes on what it was given or omits it.
 */
export type SignupGender = 'male' | 'female' | 'prefer_not_to_say';

const SIGNUP_GENDERS: readonly SignupGender[] = ['male', 'female', 'prefer_not_to_say'] as const;

export function signupGenderOf(v: unknown): SignupGender | null {
  return typeof v === 'string' && (SIGNUP_GENDERS as readonly string[]).includes(v)
    ? (v as SignupGender)
    : null;
}

export function signupMetadata(
  fullName: string,
  phone?: string | null,
  intent?: SignupIntent | null,
  gender?: SignupGender | null,
): { full_name: string; phone?: string; signup_intent?: SignupIntent; gender?: SignupGender } {
  const p = (phone ?? '').trim();
  const g = signupGenderOf(gender);
  return {
    full_name: fullName,
    ...(p ? { phone: p } : {}),
    ...(intent ? { signup_intent: intent } : {}),
    ...(g ? { gender: g } : {}),
  };
}

/**
 * The doors whose role a person may grant themselves (106, 108).
 *
 * Deliberately NOT a general role type. Adding a value here only does anything if a
 * matching open RPC exists, and the callback's map is what decides that — so a new entry
 * cannot become a privilege by itself.
 */
export type SignupIntent = 'contractor' | 'verifier';

const SIGNUP_INTENTS: readonly SignupIntent[] = ['contractor', 'verifier'] as const;

/** Narrow whatever came back from `user_metadata`, which is browser-written. */
export function signupIntentOf(v: unknown): SignupIntent | null {
  return typeof v === 'string' && (SIGNUP_INTENTS as readonly string[]).includes(v)
    ? (v as SignupIntent)
    : null;
}

/**
 * Where someone choosing "contractor" actually goes.
 *
 * To an account of their own. A contractor signs up, starts using Groundwork, and only
 * then decides whether to apply as a certified partner (133) — the application is a step
 * inside the product, not the gate in front of it. This reverses the original order,
 * where nobody could hold an account until an admin had accepted an application.
 *
 * The role itself is still never granted by anything a visitor types: that door calls
 * `register_contractor_account` after they are authenticated (106).
 */
export const CONTRACTOR_SIGNUP_PATH = '/contractor-signup';

/**
 * Does this choice lead somewhere other than this form?
 *
 * True only for the radio. Someone arriving on an invite link is signing up for a real
 * account right now — they have a project waiting — so the form stays.
 */
export function signupGoesToPartnerDoor(params: URLSearchParams): boolean {
  return !params.get('invite') && params.get('role') === 'contractor';
}

/**
 * Did this sign-up hit an address that already has an account?
 *
 * Supabase does not return an error for that case. It answers as though the sign-up
 * worked, with a user carrying NO identities and no session, so that a stranger cannot
 * use the sign-up form to discover who has an account. Our pages read that same shape
 * as success and show "check your email" — so somebody who already had an account sat
 * waiting for a confirmation that is never sent, tried again, and got the same screen.
 *
 * Reported live on 28 October: a contractor whose account was created on 22 October and
 * confirmed fifteen seconds later signed up twice more and heard nothing, and a call was
 * ended over it.
 *
 * Shared so the client form and the contractor form cannot drift: both read the same
 * signal, because both produced the same dead end.
 *
 * Note this deliberately gives up Supabase's enumeration-hiding. Groundwork already
 * tells an anonymous visitor which addresses exist — the password-reset and
 * email-OTP screens both answer differently for a known address — so the silence
 * bought nothing here and cost a real contractor an afternoon.
 */
export function isExistingAccount(
  user: { identities?: unknown[] | null } | null | undefined,
  session: unknown | null | undefined,
): boolean {
  if (session) return false;
  if (!user) return false;
  return Array.isArray(user.identities) && user.identities.length === 0;
}
