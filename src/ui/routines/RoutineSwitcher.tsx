import type { ReactNode } from 'react'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import './routines.css'

export type RoutineSwitcherProps = {
  active: Routine
  onOpenSettings: () => void
  onNew: () => void
  /** Opens the tile overview, which is how a routine is switched. */
  onOpenOverview: () => void
  /** Extra controls pinned to the trailing end of the bar. */
  children?: ReactNode
}

export function RoutineSwitcher({ active, onOpenSettings, onNew, onOpenOverview, children }: RoutineSwitcherProps) {
  return (
    <div className="routine-bar">
      <img
        className="routine-bar__logo"
        src="/logo.svg"
        alt=""
        width={22}
        height={22}
        title={`Built ${new Date(__BUILD_TIME__).toLocaleString()}`}
      />
      {/* Switching happens in the overview, where each routine shows its own
          week — a dropdown of names could not tell two routines apart. */}
      <button
        type="button"
        className="routine-bar__current"
        aria-label={`Routine: ${active.name}`}
        onClick={onOpenOverview}
      >
        {active.name}
      </button>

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
