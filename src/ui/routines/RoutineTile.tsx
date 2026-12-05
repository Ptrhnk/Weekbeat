import { Copy, Trash2 } from 'lucide-react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { format } from '@/domain/time'
import type { Instance, Routine, Template } from '@/domain/types'
import { RoutineThumbnail } from './RoutineThumbnail'
import './routines.css'

export type RoutineTileProps = {
  routine: Routine
  instances: Instance[]
  templatesById: Map<string, Template>
  active: boolean
  /** Delete is offered only while another routine could take over as active. */
  canDelete: boolean
  onPick: (routineId: string) => void
}

/** One routine as a picture of its week, plus the name and what is in it. */
export function RoutineTile({
  routine, instances, templatesById, active, canDelete, onPick,
}: RoutineTileProps) {
  return (
    <div
      className={`routine-tile${active ? ' routine-tile--active' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={routine.name}
      aria-current={active || undefined}
      onClick={() => onPick(routine.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onPick(routine.id)
        }
      }}
    >
      <RoutineThumbnail routine={routine} instances={instances} templatesById={templatesById} />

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
          data-tip="Duplicate"
          onClick={(event) => {
            event.stopPropagation()
            void record('Duplicate routine', () => repo.duplicateRoutine(routine.id, `${routine.name} copy`))
          }}
        >
          <Copy size={14} />
        </button>
        {canDelete && (
          <button
            type="button"
            aria-label={`delete ${routine.name}`}
            data-tip="Delete"
            onClick={(event) => {
              event.stopPropagation()
              // Deleting a routine takes its instances with it, and the tile is
              // one stray click away from the tile you meant.
              if (!window.confirm(`Delete "${routine.name}" and everything in it?`)) return
              void record('Delete routine', () => repo.deleteRoutine(routine.id))
            }}
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
