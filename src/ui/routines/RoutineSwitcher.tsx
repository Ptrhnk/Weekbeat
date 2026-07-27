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
  /** Extra controls pinned to the trailing end of the bar. */
  children?: ReactNode
}

/** "28 Jul 00:05" — short enough for the bar, precise enough to compare deploys. */
function buildStamp(): string {
  const at = new Date(__BUILD_TIME__)
  if (Number.isNaN(at.getTime())) return 'dev'
  return at.toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

export function RoutineSwitcher({ active, ordered, onNew, onOpenOverview, children }: RoutineSwitcherProps) {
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
      <img
        className="routine-bar__logo"
        src="/logo.svg"
        alt=""
        width={22}
        height={22}
        title={`Built ${new Date(__BUILD_TIME__).toLocaleString()}`}
      />
      {/* Visible rather than hidden in a tooltip: the point is to tell at a
          glance whether the deploy you are looking at is the one you pushed. */}
      <span className="routine-bar__build" title={new Date(__BUILD_TIME__).toLocaleString()}>
        {buildStamp()}
      </span>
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
