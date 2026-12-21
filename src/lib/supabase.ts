import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cloud sign-in and sync are optional. When VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY are not set, Ironclad behaves exactly like the
 * local-only app and hides all account UI.
 */
const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const supabaseConfigured = /^https?:\/\/[^\s]+$/i.test(rawUrl) && rawKey.length >= 20;
export const supabaseUrl = rawUrl;

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  if (!client) {
    client = createClient(rawUrl, rawKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        storageKey: 'ironclad.auth.v1',
      },
    });
  }
  return client;
}
