import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DragShift, PendingPlacement } from '@/app/store'
import { dayBounds } from '@/domain/collision'
import { deviceTimezone, localNow } from '@/domain/now'
import { format } from '@/domain/time'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template, type Weekday } from '@/domain/types'
import { DayColumn } from './DayColumn'
import { TimeGutter } from './TimeGutter'
import { ROW_HEIGHT, topFor } from './geometry'
import { useBoardGlide } from '@/ui/motion/useBoardGlide'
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
  // A drag in progress is drawn on the blocks themselves: the same instances,
  // shifted, exactly as an arrow-key move would leave them. Clamped to the
  // board so a group whose far end falls off the week still renders somewhere
  // truthful — the drop itself is what refuses an illegal move.
  const shown = useMemo(() => {
    if (!dragShift || dragShift.ids.length === 0) return instances
    const carried = new Set(dragShift.ids)
    return instances.map((instance) => {
      if (!carried.has(instance.id)) return instance
      const weekday = Math.min(Math.max(instance.weekday + dragShift.dWeekday, 0), 6) as Weekday
      const latest = gridBounds.end - instance.durationMin
      const startMin = Math.min(
        Math.max(instance.startMin + dragShift.dStart, gridBounds.start), Math.max(latest, gridBounds.start),
      ) as Min
      return { ...instance, weekday, startMin }
    })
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
