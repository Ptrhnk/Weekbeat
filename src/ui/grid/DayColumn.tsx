import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import type { Instance, Routine, Template, Weekday } from '@/domain/types'
import { InstanceBlock } from './InstanceBlock'
import { slotStarts, type Bounds } from './geometry'

export type DayColumnProps = {
  routine: Routine
  weekday: Weekday
  instances: Instance[]
  templatesById: Map<string, Template>
  /** Union bounds across the week, so all seven columns share one row grid. */
  gridBounds: Bounds
  onSelectInstance?: (instanceId: string) => void
}

export function DayColumn({
  routine, weekday, instances, templatesById, gridBounds, onSelectInstance,
}: DayColumnProps) {
  const own = dayBounds(routine, weekday)
  const forDay = instances.filter((i) => i.weekday === weekday)

  return (
    <div className="day-column" data-testid={`day-column-${weekday}`}>
      {slotStarts(gridBounds).map((start) => {
        const outOfBounds = start < own.start || start >= own.end
        return (
          <div
            key={start}
            className={`day-column__slot${outOfBounds ? ' day-column__slot--out-of-bounds' : ''}`}
            data-slot-start={start}
          />
        )
      })}

      {assignLanes(forDay).map(({ instance, lane, lanes }) => {
        const template = templatesById.get(instance.templateId)
        if (!template) return null
        return (
          <InstanceBlock
            key={instance.id}
            instance={instance}
            template={template}
            bounds={gridBounds}
            lane={lane}
            lanes={lanes}
            onSelect={onSelectInstance}
          />
        )
      })}
    </div>
  )
}
