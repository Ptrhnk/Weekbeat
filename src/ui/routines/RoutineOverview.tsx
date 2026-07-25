import { X } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { usePersistentChoice } from '@/app/usePersistentChoice'
import { useInstancesByRoutine } from '@/app/useRoutineData'
import * as repo from '@/data/repo'
import {
  ROUTINE_SORTS, ROUTINE_SORT_LABELS, isRoutineSort,
} from '@/domain/routineSort'
import { SEASON_LABELS, groupRoutinesBySeason } from '@/domain/season'
import type { Instance, Routine, Template } from '@/domain/types'
import { RoutineTile } from './RoutineTile'
import './routines.css'

const NONE: Instance[] = []

export type RoutineOverviewProps = {
  routines: Routine[]
  activeId: string
  templates: Template[]
  onClose: () => void
  onNew: () => void
}

/**
 * Full-screen picker: every routine as a tile showing its own week. Choosing one
 * activates it and closes, which is why the overlay is the only way in and out —
 * there is no state here worth keeping between openings.
 */
export function RoutineOverview({ routines, activeId, templates, onClose, onNew }: RoutineOverviewProps) {
  const instancesByRoutine = useInstancesByRoutine()
  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates])
  const [sort, setSort] = usePersistentChoice('calendizer:routineSort', 'newest', isRoutineSort)
  const groups = useMemo(() => groupRoutinesBySeason(routines, sort), [routines, sort])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function activate(routineId: string) {
    if (routineId !== activeId) await repo.setActiveRoutine(routineId)
    onClose()
  }

  return (
    <div className="routine-overview" onPointerDown={onClose}>
      <div
        className="routine-overview__panel"
        role="dialog"
        aria-label="Routines"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="routine-overview__head">
          <h2>Routines</h2>

          <div className="routine-overview__sort" role="group" aria-label="Sort routines">
            {ROUTINE_SORTS.map((mode) => (
              <button
                key={mode}
                type="button"
                className="routine-overview__sort-btn"
                aria-pressed={sort === mode}
                onClick={() => setSort(mode)}
              >
                {ROUTINE_SORT_LABELS[mode]}
              </button>
            ))}
          </div>

          <button type="button" onClick={onNew}>+ New</button>
          <button type="button" aria-label="Close routines" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        {/* Both sections are always drawn, empty or not — they are the shape of
            the screen, not a summary of what happens to exist. */}
        {groups.map((group) => (
          <section key={group.season} className="routine-overview__season">
            <h3>{SEASON_LABELS[group.season]}</h3>
            {group.routines.length === 0 ? (
              <p className="routine-overview__empty">
                No {SEASON_LABELS[group.season].toLowerCase()} routines yet.
              </p>
            ) : (
              <div className="routine-overview__grid">
                {group.routines.map((routine) => (
                  <RoutineTile
                    key={routine.id}
                    routine={routine}
                    instances={instancesByRoutine.get(routine.id) ?? NONE}
                    templatesById={templatesById}
                    active={routine.id === activeId}
                    canDelete={routines.length > 1}
                    onPick={(routineId) => void activate(routineId)}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
