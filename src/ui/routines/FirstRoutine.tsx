import { useState } from 'react'
import * as repo from '@/data/repo'
import './routines.css'

/** Renamed in Routine settings; this is only what it opens with. */
export const FIRST_ROUTINE_NAME = 'My routine'

/**
 * What a brand-new account opens onto: no routines, no activities, nothing to
 * plan against. The planner needs an active routine to render at all, so this
 * stands in until there is one.
 *
 * The button makes the routine outright rather than opening the create dialog.
 * Nobody arriving for the first time knows what to call a routine or which
 * hours it should cover, and every one of those answers can be changed later —
 * so it takes the defaults and drops them into the planner.
 */
export function FirstRoutine() {
  const [creating, setCreating] = useState(false)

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
      </div>
    </main>
  )
}
