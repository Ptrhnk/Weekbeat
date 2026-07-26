import { useState } from 'react'
import * as repo from '@/data/repo'
import { NewRoutineDialog } from './NewRoutineDialog'
import './routines.css'

/**
 * What a brand-new account opens onto: no routines, no activities, nothing to
 * plan against. The planner needs an active routine to render at all, so this
 * stands in until there is one.
 */
export function FirstRoutine() {
  const [creating, setCreating] = useState(false)

  return (
    <main className="first-run">
      <div className="first-run__card">
        <img className="first-run__logo" src="/logo.svg" alt="" width={56} height={56} />
        <h1>Weekbeat</h1>
        <p>
          Plan a week you actually repeat. Start with a routine — the hours it
          covers, and the activities you drop into it.
        </p>
        <button type="button" className="first-run__cta" onClick={() => setCreating(true)}>
          Create your first routine
        </button>
      </div>

      {creating && (
        // A first routine with an empty palette has nothing to drag into it, so
        // the starter activities come with it.
        <NewRoutineDialog
          onCreated={async () => { await repo.createStarterActivities() }}
          onClose={() => setCreating(false)}
        />
      )}
    </main>
  )
}
