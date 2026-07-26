import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/data/supabase'
import { sync } from '@/data/sync/engine'
import { supabaseBackend } from '@/data/sync/supabase-backend'

export type SyncState = {
  /** null while unconfigured or signed out. */
  session: Session | null
  configured: boolean
  signIn: (email: string) => Promise<{ error: string | null }>
  signInWithGithub: () => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  syncNow: () => Promise<void>
}

/**
 * Supabase sync, opt-in and local-first. Signed out (or unconfigured) the app is
 * pure Dexie. Signed in, it syncs on mount, window focus, ~2s after a mutation
 * (via `changeSignal`), and every 5 minutes. Failures leave rows dirty to drain
 * on the next run.
 */
export function useSync(changeSignal: unknown[]): SyncState {
  const [session, setSession] = useState<Session | null>(null)
  const running = useRef(false)

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const syncNow = useCallback(async () => {
    if (!supabase || !session || running.current) return
    running.current = true
    try {
      await sync(supabaseBackend(supabase, session.user.id))
    } catch {
      // Offline or a transient error: rows stay dirty and drain next time.
    } finally {
      running.current = false
    }
  }, [session])

  // Mount (once signed in), window focus, and a 5-minute heartbeat.
  useEffect(() => {
    if (!session) return
    void syncNow()
    const onFocus = () => void syncNow()
    window.addEventListener('focus', onFocus)
    const timer = window.setInterval(() => void syncNow(), 5 * 60 * 1000)
    return () => { window.removeEventListener('focus', onFocus); window.clearInterval(timer) }
  }, [session, syncNow])

  // Debounced ~2s after any local write (the live-query arrays are the signal).
  useEffect(() => {
    if (!session) return
    const id = window.setTimeout(() => void syncNow(), 2000)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, ...changeSignal])

  const signIn = useCallback(async (email: string) => {
    if (!supabase) return { error: 'Sync is not configured.' }
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    return { error: error?.message ?? null }
  }, [])

  /**
   * GitHub sign-in. No email leaves the building, so it sidesteps the magic
   * link's rate limit entirely — and there is nothing for the user to wait for.
   */
  const signInWithGithub = useCallback(async () => {
    if (!supabase) return { error: 'Sync is not configured.' }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      // Where GitHub returns to *after* Supabase has handled the callback. The
      // callback itself is registered on the GitHub app and points at Supabase.
      options: { redirectTo: window.location.origin },
    })
    return { error: error?.message ?? null }
  }, [])

  const signOut = useCallback(async () => { await supabase?.auth.signOut() }, [])

  return { session, configured: supabase !== null, signIn, signInWithGithub, signOut, syncNow }
}
