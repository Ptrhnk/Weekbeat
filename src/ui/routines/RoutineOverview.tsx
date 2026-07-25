import { Copy, Trash2, X } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { usePersistentChoice } from '@/app/usePersistentChoice'
import { useInstancesByRoutine } from '@/app/useRoutineData'
import * as repo from '@/data/repo'
import {
  ROUTINE_SORTS, ROUTINE_SORT_LABELS, isRoutineSort, sortRoutines,
} from '@/domain/routineSort'
import { format } from '@/domain/time'
import type { Instance, Routine, Template } from '@/domain/types'
import { RoutineThumbnail } from './RoutineThumbnail'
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
  const ordered = useMemo(() => sortRoutines(routines, sort), [routines, sort])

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

        <div className="routine-overview__grid">
          {ordered.map((routine) => {
            const instances = instancesByRoutine.get(routine.id) ?? NONE
            const active = routine.id === activeId
            return (
              <div
                key={routine.id}
                className={`routine-tile${active ? ' routine-tile--active' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={routine.name}
                aria-current={active || undefined}
                onClick={() => void activate(routine.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    void activate(routine.id)
                  }
                }}
              >
                <RoutineThumbnail
                  routine={routine}
                  instances={instances}
                  templatesById={templatesById}
                />

                <div className="routine-tile__meta">
                  <span className="routine-tile__name">{routine.name}</span>
                  <span className="routine-tile__sub">
                    {instances.length} {instances.length === 1 ? 'activity' : 'activities'}
                    {' · '}
                    {format(routine.dayStart)}–{format(routine.dayEnd)}
                  </span>
                </div>

                {/* Same hover-action pattern as the activity cards: the row eats
                    pointerdown so a press never counts as picking the tile. */}
                <div className="routine-tile__actions" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-label={`duplicate ${routine.name}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      void repo.duplicateRoutine(routine.id, `${routine.name} copy`)
                    }}
                  >
                    <Copy size={14} />
                  </button>
                  {routines.length > 1 && (
                    <button
                      type="button"
                      aria-label={`delete ${routine.name}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        // Deleting a routine takes its instances with it, and the
                        // tile is one stray click away from the tile you meant.
                        if (!window.confirm(`Delete "${routine.name}" and everything in it?`)) return
                        void repo.deleteRoutine(routine.id)
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
