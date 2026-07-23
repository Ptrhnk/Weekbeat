import type { ReactNode } from 'react'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import './routines.css'

export type RoutineSwitcherProps = {
  routines: Routine[]
  active: Routine
  onOpenSettings: () => void
  /** Extra controls pinned to the trailing end of the bar. */
  children?: ReactNode
}

export function RoutineSwitcher({ routines, active, onOpenSettings, children }: RoutineSwitcherProps) {
  return (
    <div className="routine-bar">
      <label htmlFor="routine-select">Routine</label>
      <select
        id="routine-select"
        value={active.id}
        onChange={(event) => repo.setActiveRoutine(event.target.value)}
      >
        {routines.map((routine) => (
          <option key={routine.id} value={routine.id}>{routine.name}</option>
        ))}
      </select>

      <button
        type="button"
        onClick={async () => {
          const name = window.prompt('Name for the copy', `${active.name} copy`)
          if (name) await repo.duplicateRoutine(active.id, name)
        }}
      >
        Duplicate
      </button>

      <button
        type="button"
        onClick={async () => {
          const name = window.prompt('Name for the new routine')
          if (name) await repo.createRoutine({ name })
        }}
      >
        New
      </button>

      <button type="button" onClick={onOpenSettings}>Settings</button>
      {children}
    </div>
  )
}
