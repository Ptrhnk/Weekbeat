import { useEffect, useMemo, useState } from 'react'
import { dayBounds } from '@/domain/collision'
import { localNow } from '@/domain/now'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template } from '@/domain/types'
import { DayColumn } from './DayColumn'
import { TimeGutter } from './TimeGutter'
import { topFor } from './geometry'
import './grid.css'

export type WeekGridProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  /** When false, the :30 divisions are dimmed to leave an hourly grid. */
  showHalfHourLines?: boolean
  editingInstanceId?: string
  /** While a template's editor is open, its instances pulse to show what it drives. */
  pulseTemplateId?: string
  selection?: string[]
  /** Selected instances that follow the current group drag, dimmed in place. */
  movingIds?: string[]
  onSelectInstance?: (instanceId: string) => void
  onAdditiveSelectInstance?: (instanceId: string) => void
  onRangeSelectInstance?: (instanceId: string) => void
}

export function WeekGrid({
  routine, templates, instances, showHalfHourLines = true,
  editingInstanceId, pulseTemplateId, selection, movingIds,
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
  const now = localNow(routine.timezone)
  const nowVisible = now.nowMin >= gridBounds.start && now.nowMin < gridBounds.end
  const nowTop = nowVisible ? topFor(gridBounds, now.nowMin as Min) : null

  return (
    <div className={`week-grid${showHalfHourLines ? '' : ' week-grid--flat'}`} role="table">
      {/* The gutter header is decorative — role="presentation" keeps
          getAllByRole('columnheader') at exactly seven entries. */}
      <div className="week-grid__header" role="presentation" />
      {WEEKDAYS.map((weekday) => (
        <div className="week-grid__header" role="columnheader" key={weekday}>
          {WEEKDAY_LABELS[weekday]}
        </div>
      ))}

      <TimeGutter bounds={gridBounds} />
      {WEEKDAYS.map((weekday) => (
        <DayColumn
          key={weekday}
          routine={routine}
          weekday={weekday}
          instances={instances}
          templatesById={templatesById}
          gridBounds={gridBounds}
          editingInstanceId={editingInstanceId}
          pulseTemplateId={pulseTemplateId}
          selection={selection}
          movingIds={movingIds}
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
