import { useState } from 'react'
import * as repo from '@/data/repo'
import type { SyncState } from '@/app/useSync'
import { SignInDialog } from '@/ui/sync/SignInDialog'
import './routines.css'

/** Renamed in Routine settings; this is only what it opens with. */
export const FIRST_ROUTINE_NAME = 'My routine'

export type FirstRoutineProps = {
  /** Omitted in a build without sync, which then offers no sign-in. */
  sync?: SyncState
}

/**
 * What a brand-new account opens onto: no routines, no activities, nothing to
 * plan against. The planner needs an active routine to render at all, so this
 * stands in until there is one.
 *
 * Creating makes the routine outright rather than opening the create dialog.
 * Nobody arriving for the first time knows what to call a routine or which
 * hours it should cover, and every one of those answers can be changed later.
 *
 * Signing in has to be reachable from here. It used to live only in the routine
 * bar, which does not render until a routine exists — so somebody who already
 * had a library was forced to create a throwaway routine and a set of starter
 * activities before they could sign in and pull down the real ones.
 */
export function FirstRoutine({ sync }: FirstRoutineProps) {
  const [creating, setCreating] = useState(false)
  const [signingIn, setSigningIn] = useState(false)

  async function create() {
    // Guarded against a double press: the planner only replaces this screen once
    // the live query catches up, which leaves the button pressable in between.
    if (creating) return
    setCreating(true)
    try {
      await repo.createRoutine({ name: FIRST_ROUTINE_NAME })
      await repo.createStarterActivities()
    } catch {
      setCreating(false)
    }
  }

  return (
    <main className="first-run">
      <div className="first-run__card">
        <img className="first-run__logo" src="/logo.svg" alt="" width={56} height={56} />
        <h1>Weekbeat</h1>
        <p>
          Set the rhythm of your week. Start with a routine — the hours it
          resonates with, and the activities you drop into it.
        </p>
        <button
          type="button"
          className="first-run__cta"
          disabled={creating}
          onClick={() => void create()}
        >
          {creating ? 'Setting up…' : 'Create your first routine'}
        </button>

        {sync?.configured && !sync.session && (
          <p className="first-run__signin">
            Already have a week saved?{' '}
            <button type="button" onClick={() => setSigningIn(true)}>Sign in</button>
          </p>
        )}
      </div>

      {signingIn && sync && (
        <SignInDialog state={sync} onClose={() => setSigningIn(false)} />
      )}
    </main>
  )
}
