import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import './routines.css'

export type RoutineSwitcherProps = {
  active: Routine
  /** Ordered as the overview lists them, so the arrows walk the same sequence. */
  ordered: Routine[]
  onNew: () => void
  /** Opens the tile overview, which is how a routine is switched. */
  onOpenOverview: () => void
  /** Opens the About modal, which carries the build stamp. */
  onOpenAbout: () => void
  /** Extra controls pinned to the trailing end of the bar. */
  children?: ReactNode
}

export function RoutineSwitcher({ active, ordered, onNew, onOpenOverview, onOpenAbout, children }: RoutineSwitcherProps) {
  // Step to the neighbouring routine without opening the overview. Wraps, so a
  // pair can be flipped between with one arrow.
  const at = ordered.findIndex((r) => r.id === active.id)
  const step = (delta: number) => {
    if (ordered.length < 2 || at === -1) return
    const next = ordered[(at + delta + ordered.length) % ordered.length]!
    void repo.setActiveRoutine(next.id)
  }

  return (
    <div className="routine-bar">
      {/* The mark is the way into About, where the build stamp lives — it used
          to sit in the bar, where it was noise for everyone but the deployer. */}
      <button type="button" className="routine-bar__logo" aria-label="About Weekbeat" onClick={onOpenAbout}>
        <img src="/logo.svg" alt="" width={22} height={22} />
      </button>
      {ordered.length > 1 && (
        <div className="routine-bar__steps">
          <button type="button" aria-label="Previous routine" onClick={() => step(-1)}>
            <ChevronLeft size={14} />
          </button>
          <button type="button" aria-label="Next routine" onClick={() => step(1)}>
            <ChevronRight size={14} />
          </button>
        </div>
      )}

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

      {children}
    </div>
  )
}
