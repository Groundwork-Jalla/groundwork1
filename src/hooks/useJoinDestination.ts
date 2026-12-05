import { useAuth } from '@/contexts/AuthContext';
import { useHomePath } from '@/lib/auth/home-path';
import { joinDestination } from '@/lib/auth/returning-user';

/**
 * The href for the landing page's "Sign up to Groundwork" button.
 *
 * Reads the session and role-aware home path so a signed-in visitor is sent straight
 * to their own surface (`/admin`, `/work`, `/verifiers`, or `/dashboard`) rather than
 * a route that bounces them.
 */
export function useJoinDestination(): string {
  const { session } = useAuth();
  const home = useHomePath();
  return joinDestination(!!session, home && home !== '/' ? home : '/dashboard');
}
