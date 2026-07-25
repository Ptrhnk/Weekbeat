import type { ReactNode } from 'react'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import './routines.css'

export type RoutineSwitcherProps = {
  routines: Routine[]
  active: Routine
  onOpenSettings: () => void
  onNew: () => void
  /** Extra controls pinned to the trailing end of the bar. */
  children?: ReactNode
}

export function RoutineSwitcher({ routines, active, onOpenSettings, onNew, children }: RoutineSwitcherProps) {
  return (
    <div className="routine-bar">
      <img className="routine-bar__logo" src="/logo.svg" alt="" width={22} height={22} />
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

      <button type="button" onClick={onNew}>New</button>

      <button type="button" onClick={onOpenSettings}>Settings</button>
      {children}
    </div>
  )
}
