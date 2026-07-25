import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/**
 * The Supabase client, or `null` when the env vars are absent — in which case the
 * app runs entirely local-first on Dexie, exactly as v1 did. Sync and auth are
 * opt-in and only wire up when this is configured.
 */
export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } }) : null

export const syncConfigured = supabase !== null
