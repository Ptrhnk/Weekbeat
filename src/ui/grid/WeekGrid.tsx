import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DragShift, PendingPlacement } from '@/app/store'
import { dayBounds } from '@/domain/collision'
import { deviceTimezone, localNow } from '@/domain/now'
import { format } from '@/domain/time'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template, type Weekday } from '@/domain/types'
import { DayColumn, standInId } from './DayColumn'
import { TimeGutter } from './TimeGutter'
import { ROW_HEIGHT, topFor } from './geometry'
import { useBoardGlide } from '@/ui/motion/useBoardGlide'
import { copyOf } from '@/ui/dnd/dragMath'
import './grid.css'

export type WeekGridProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  /** Shade alternating hours into soft bands instead of ruling lines. */
  zebra?: boolean
  /** Cmd/Ctrl is down: empty slots offer to become a new activity. */
  creating?: boolean
  editingInstanceId?: string
  /** While a template's editor is open, its instances pulse to show what it drives. */
  pulseTemplateId?: string
  /** Empty-slot target while the New Activity modal is open; drawn as a growing outline. */
  pendingPlacement?: PendingPlacement | null
  selection?: string[]
  /** Activities with practice log entries, so their sessions show the log icon. */
  loggedTemplateIds?: Set<string>
  /** Shown in the empty corner over the time gutter (the undo and redo buttons). */
  corner?: ReactNode
  /** The move a drag is proposing; blocks are drawn shifted by it. */
  dragShift?: DragShift | null
  onSelectInstance?: (instanceId: string) => void
  onAdditiveSelectInstance?: (instanceId: string) => void
  onRangeSelectInstance?: (instanceId: string) => void
}

export function WeekGrid({
  routine, templates, instances, zebra = true, creating = false,
  editingInstanceId, pulseTemplateId, pendingPlacement, selection, dragShift, corner, loggedTemplateIds,
  onSelectInstance, onAdditiveSelectInstance, onRangeSelectInstance,
}: WeekGridProps) {
  const templatesById = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates],
  )

  // Every column shares one row grid, spanning the union of all seven days.
  const gridBounds = useMemo(() => {
    const all = WEEKDAYS.map((d) => dayBounds(routine, d))
    return {
      start: Math.min(...all.map((b) => b.start)) as Min,
      end: Math.max(...all.map((b) => b.end)) as Min,
    }
  }, [routine])

  // The "now" line: recompute each minute so it creeps down the grid.
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  // What a drag draws. While held, the carried blocks stay where they are
  // stored and follow the pointer by a CSS offset ([data-dragging]); `landing`
  // gives each one the start it would drop on, for its time line. Once let go
  // they are drawn at their target until the stored rows catch up, unless a
  // row is already there. An Option-drag does all this to stand-ins
  // (`copy:<id>`) and leaves the originals alone.
  //
  // Targets are clamped to the board so a group whose far end falls off the
  // week still renders somewhere truthful; the drop itself refuses an illegal move.
  const { shown, landing } = useMemo(() => {
    const landing = new Map<string, Min>()
    if (!dragShift || dragShift.ids.length === 0) return { shown: instances, landing }
    const carried = new Set(dragShift.ids)
    const settling = dragShift.settling
    const shifted = (instance: Instance): Instance => {
      const weekday = Math.min(Math.max(instance.weekday + dragShift.dWeekday, 0), 6) as Weekday
      const latest = gridBounds.end - instance.durationMin
      const startMin = Math.min(
        Math.max(instance.startMin + dragShift.dStart, gridBounds.start), Math.max(latest, gridBounds.start),
      ) as Min
      return { ...instance, weekday, startMin }
    }
    if (dragShift.copy) {
      const standIns = instances.filter((i) => carried.has(i.id)).flatMap((i) => {
        const standIn = { ...i, id: standInId(i.id) }
        // Gone in the render its copy arrives, so the copy takes over from it.
        if (settling) return copyOf(dragShift, i, instances) ? [] : [shifted(standIn)]
        landing.set(standIn.id, shifted(i).startMin)
        return [standIn]
      })
      return { shown: [...instances, ...standIns], landing }
    }
    const shown = instances.map((instance) => {
      if (!carried.has(instance.id)) return instance
      if (!settling) {
        landing.set(instance.id, shifted(instance).startMin)
        return instance
      }
      const at = settling[instance.id]
      if (at && instance.weekday === at.weekday && instance.startMin === at.startMin) return instance
      return shifted(instance)
    })
    return { shown, landing }
  }, [instances, dragShift, gridBounds])

  const gridRef = useRef<HTMLDivElement>(null)
  useBoardGlide(gridRef, shown, routine.id)

  const now = localNow(deviceTimezone())
  const nowVisible = now.nowMin >= gridBounds.start && now.nowMin < gridBounds.end
  const nowTop = nowVisible ? topFor(gridBounds, now.nowMin as Min) : null

  const gridClass = [
    'week-grid',
    zebra ? 'week-grid--zebra' : '',
    creating ? 'week-grid--creating' : '',
  ].filter(Boolean).join(' ')

  return (
    // The row height lives in geometry.ts, where the block positions are
    // computed from it; the stylesheet reads it back from here so the slot
    // boxes can never be a different height from the rows blocks are placed on.
    <div
      ref={gridRef}
      className={gridClass}
      role="table"
      style={{ ['--row-height' as string]: `${ROW_HEIGHT}px` }}
    >
      {/* The gutter header is decorative — role="presentation" keeps
          getAllByRole('columnheader') at exactly seven entries. */}
      <div className="week-grid__header week-grid__corner" role="presentation">{corner}</div>
      {WEEKDAYS.map((weekday) => (
        <div className="week-grid__header" role="columnheader" key={weekday}>
          {WEEKDAY_LABELS[weekday]}
        </div>
      ))}

      <TimeGutter bounds={gridBounds} nowTop={nowTop} nowLabel={format(now.nowMin as Min)} />
      {WEEKDAYS.map((weekday) => (
        <DayColumn
          key={weekday}
          routine={routine}
          weekday={weekday}
          instances={shown}
          landing={landing}
          templatesById={templatesById}
          loggedTemplateIds={loggedTemplateIds}
          gridBounds={gridBounds}
          editingInstanceId={editingInstanceId}
          pulseTemplateId={pulseTemplateId}
          pendingPlacement={pendingPlacement}
          selection={selection}
          nowTop={nowTop}
          isToday={now.weekday === weekday}
          onSelectInstance={onSelectInstance}
          onAdditiveSelectInstance={onAdditiveSelectInstance}
          onRangeSelectInstance={onRangeSelectInstance}
        />
      ))}
    </div>
  )
}
