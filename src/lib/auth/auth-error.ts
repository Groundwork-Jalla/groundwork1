import type { TKey } from '@/lib/i18n';

/**
 * Translates common English Supabase Auth error messages into localized user copy
 * so French-language users never see raw English backend auth errors.
 */
export function translateAuthError(
  rawMessage: string | null | undefined,
  t: (key: TKey) => string,
): string {
  const msg = (rawMessage ?? '').trim();
  if (!msg || msg === '{}') return t('errors.generic');
  const lower = msg.toLowerCase();

  if (lower.includes('invalid login credentials') || lower.includes('invalid email or password')) {
    return t('errors.authInvalidCredentials');
  }
  if (lower.includes('email not confirmed')) {
    return t('errors.authEmailNotConfirmed');
  }
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return t('errors.authAlreadyRegistered');
  }
  if (lower.includes('password should be') || lower.includes('weak password') || lower.includes('password is too short')) {
    return t('errors.authWeakPassword');
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('for security purposes, you can only request this after')) {
    return t('errors.authRateLimited');
  }
  if (lower.includes('expired') || lower.includes('otp_expired') || lower.includes('token has expired')) {
    return t('errors.authExpiredLink');
  }
  return msg;
}
