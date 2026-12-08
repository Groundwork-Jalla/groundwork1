import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);

export const MAIN_APP_URL =
  (import.meta.env.VITE_MAIN_APP_URL as string | undefined)?.replace(/\/+$/, '') || 'https://tryjalla.com';

export function suppliesCallbackOrigin(): string {
  const configured = (import.meta.env.VITE_SUPPLIES_APP_URL as string | undefined)?.replace(/\/+$/, '');
  if (typeof window === 'undefined') return configured || 'https://supplies.tryjalla.com';
  const origin = window.location.origin;
  if (origin.startsWith('capacitor://') || origin.startsWith('ionic://')) {
    return configured || 'https://supplies.tryjalla.com';
  }
  return origin.replace(/\/+$/, '');
}
