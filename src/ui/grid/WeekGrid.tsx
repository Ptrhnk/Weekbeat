import { useMemo } from 'react'
import { dayBounds } from '@/domain/collision'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template } from '@/domain/types'
import { DayColumn } from './DayColumn'
import { TimeGutter } from './TimeGutter'
import './grid.css'

export type WeekGridProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  /** When false, the :30 divisions are dimmed to leave an hourly grid. */
  showHalfHourLines?: boolean
  editingInstanceId?: string
  selection?: string[]
  /** Selected instances that follow the current group drag, dimmed in place. */
  movingIds?: string[]
  onSelectInstance?: (instanceId: string) => void
  onAdditiveSelectInstance?: (instanceId: string) => void
  onRangeSelectInstance?: (instanceId: string) => void
}

export function WeekGrid({
  routine, templates, instances, showHalfHourLines = true,
  editingInstanceId, selection, movingIds,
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
          selection={selection}
          movingIds={movingIds}
          onSelectInstance={onSelectInstance}
          onAdditiveSelectInstance={onAdditiveSelectInstance}
          onRangeSelectInstance={onRangeSelectInstance}
        />
      ))}
    </div>
  )
}
