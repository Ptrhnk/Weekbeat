import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as repo from '@/data/repo'
import { supabase } from '@/data/supabase'
import { clearWatermark, pullOnly, sync } from '@/data/sync/engine'
import { supabaseBackend } from '@/data/sync/supabase-backend'
import { setAudioRemote, supabaseAudioStore, syncAudio } from '@/data/sync/audioBackup'

/** Local work found on the device when an account signed in. */
export type PendingClaim = { routines: number; activities: number }

export type SyncState = {
  /** null while unconfigured or signed out. */
  session: Session | null
  configured: boolean
  signIn: (email: string) => Promise<{ error: string | null }>
  signInWithGithub: () => Promise<{ error: string | null }>
  /** Pushes outstanding changes first, and refuses to clear if that fails. */
  signOut: () => Promise<{ error: string | null }>
  syncNow: () => Promise<void>
  /**
   * Set when signing in found local work that has never belonged to an account.
   * Syncing is held until `resolveClaim` says what to do with it — pushing it
   * uninvited would hand one person's week to whoever signed in next.
   */
  pendingClaim: PendingClaim | null
  resolveClaim: (keep: boolean) => Promise<void>
}

/**
 * Supabase sync, opt-in and local-first. Signed out (or unconfigured) the app is
 * pure Dexie. Signed in, it syncs on mount, window focus, ~2s after a mutation
 * (via `changeSignal`), and every 5 minutes. Failures leave rows dirty to drain
 * on the next run.
 */
/** Remembers that an account has answered the claim question on this device. */
const claimKey = (userId: string) => `calendizer:claimSettled:${userId}`
const claimSettled = (userId: string) => localStorage.getItem(claimKey(userId)) !== null
const settleClaim = (userId: string) => localStorage.setItem(claimKey(userId), '1')
const forgetClaim = (userId: string) => localStorage.removeItem(claimKey(userId))

export function useSync(changeSignal: unknown[]): SyncState {
  const [session, setSession] = useState<Session | null>(null)
  const [pendingClaim, setPendingClaim] = useState<PendingClaim | null>(null)
  /**
   * Whether the claim question has been answered for this session. Starts false
   * and gates syncing, because the check is asynchronous: without it the first
   * sync fires in the same commit the session appears, pushing anonymous rows
   * before anyone is asked — and pulling the account's library on top, so the
   * claim then re-keys and re-uploads the account's own rows as well.
   */
  const [claimChecked, setClaimChecked] = useState(false)
  /** Taken when the claim is detected, before any pull can add to it. */
  const claimScope = useRef<repo.LocalSnapshot | null>(null)
  const running = useRef(false)

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // Signed in, a recording missing from this computer can be fetched.
  useEffect(() => {
    setAudioRemote(supabase && session ? { store: supabaseAudioStore(supabase), userId: session.user.id } : null)
    return () => setAudioRemote(null)
  }, [session])

  const syncNow = useCallback(async () => {
    if (!supabase || !session || running.current) return
    running.current = true
    try {
      await sync(supabaseBackend(supabase, session.user.id), session.user.id)
      // Recordings upload on their own queue; a failure retries next time.
      await syncAudio(supabaseAudioStore(supabase), session.user.id)
    } catch {
      // Offline or a transient error: rows stay dirty and drain next time.
    } finally {
      running.current = false
    }
  }, [session])

  /**
   * Anything on the device when an account arrives predates that account —
   * signing out clears the store, so local rows can only be anonymous work.
   * Ask before pushing them anywhere.
   *
   * The answer is remembered per account. Without that the question returns on
   * every reload: a persisted session restores, the kept work is still local,
   * and it looks exactly like a fresh sign-in. Cleared on sign-out, so the next
   * anonymous library is asked about again.
   */
  useEffect(() => {
    if (!session) { setPendingClaim(null); setClaimChecked(false); claimScope.current = null; return }
    if (claimSettled(session.user.id)) { setPendingClaim(null); setClaimChecked(true); return }

    let cancelled = false
    void (async () => {
      const counts = await repo.countLocalData()
      // Recorded now, before the account's own rows can arrive. Snapshotting at
      // resolve time would sweep them in and re-key the account's library too.
      const scope = await repo.snapshotLocalIds()
      if (cancelled) return
      const found = counts.routines > 0 || counts.activities > 0
      // Nothing to claim is itself an answer; settle it so an empty device does
      // not re-check on every reload.
      if (!found) settleClaim(session.user.id)
      claimScope.current = found ? scope : null
      setPendingClaim(found ? counts : null)
      setClaimChecked(true)
    })()
    return () => { cancelled = true }
  }, [session])

  const resolveClaim = useCallback(async (keep: boolean) => {
    if (!supabase || !session) return
    if (!keep) {
      // Only this device's sketch goes — nothing of the account's is local yet,
      // since syncing is held until now. Pull before dropping the dialog, or
      // the screen sits empty and reads as though the account was wiped too.
      await repo.clearLocalData()
      try {
        await pullOnly(supabaseBackend(supabase, session.user.id), session.user.id)
      } catch {
        // Offline: the account's rows arrive on the next successful sync.
      }
      settleClaim(session.user.id)
      setPendingClaim(null)
      return
    }

    // Pull before reconciling, and reconcile before pushing. Pushing first
    // would upload a duplicate of every activity the account already has —
    // by the time its library arrived there would be nothing left to merge.
    const mine = claimScope.current ?? await repo.snapshotLocalIds()
    try {
      await pullOnly(supabaseBackend(supabase, session.user.id), session.user.id)
    } catch {
      // Offline: claim against what is here. The merge is by name, so a later
      // sync still lands on the account's own activities where they match.
    }
    await repo.claimLocalData(mine)
    settleClaim(session.user.id)
    setPendingClaim(null)
  }, [session])

  /** Nothing leaves the device until the claim question has an answer. */
  const readyToSync = session !== null && claimChecked && pendingClaim === null

  // Mount (once signed in), window focus, and a 5-minute heartbeat. Held while
  // a claim is outstanding so nothing is pushed before the user has said so.
  useEffect(() => {
    if (!readyToSync) return
    void syncNow()
    const onFocus = () => void syncNow()
    window.addEventListener('focus', onFocus)
    const timer = window.setInterval(() => void syncNow(), 5 * 60 * 1000)
    return () => { window.removeEventListener('focus', onFocus); window.clearInterval(timer) }
  }, [readyToSync, syncNow])

  // Debounced ~2s after any local write (the live-query arrays are the signal).
  useEffect(() => {
    if (!readyToSync) return
    const id = window.setTimeout(() => void syncNow(), 2000)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyToSync, ...changeSignal])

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

  /**
   * Push what is outstanding, then empty the device.
   *
   * Without the clear, the next account to sign in adopts this one's week: the
   * rows are still there, the first edit marks them dirty, and they push. The
   * push has to come first and has to succeed — clearing unsynced work would
   * destroy it, so a failure here leaves everything alone and says so.
   */
  const signOut = useCallback(async () => {
    if (!supabase || !session) return { error: null }
    try {
      await sync(supabaseBackend(supabase, session.user.id), session.user.id)
    } catch {
      return { error: 'Could not save your changes. Check your connection and try again.' }
    }
    // Clearing the device deletes its audio, so every recording must be in
    // Storage first.
    const audio = await syncAudio(supabaseAudioStore(supabase), session.user.id)
    if (audio.failed > 0) {
      return { error: 'Some recordings are not backed up yet. Check your connection and try again.' }
    }
    await repo.clearLocalData()
    clearWatermark(session.user.id)
    forgetClaim(session.user.id)
    await supabase.auth.signOut()
    return { error: null }
  }, [session])

  return {
    session,
    configured: supabase !== null,
    signIn,
    signInWithGithub,
    signOut,
    syncNow,
    pendingClaim,
    resolveClaim,
  }
}
