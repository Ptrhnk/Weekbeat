import { useDroppable } from '@dnd-kit/core'
import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { encodeSlot } from '@/ui/dnd/ids'
import { InstanceBlock } from './InstanceBlock'
import { slotStarts, type Bounds } from './geometry'

export type DayColumnProps = {
  routine: Routine
  weekday: Weekday
  instances: Instance[]
  templatesById: Map<string, Template>
  /** Union bounds across the week, so all seven columns share one row grid. */
  gridBounds: Bounds
  editingInstanceId?: string
  pulseTemplateId?: string
  selection?: string[]
  movingIds?: string[]
  /** Pixel offset of the current-time line, or null when now is outside the grid. */
  nowTop?: number | null
  isToday?: boolean
  onSelectInstance?: (instanceId: string) => void
  onAdditiveSelectInstance?: (instanceId: string) => void
  onRangeSelectInstance?: (instanceId: string) => void
}

function SlotCell({
  weekday, start, outOfBounds,
}: { weekday: Weekday; start: Min; outOfBounds: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: encodeSlot(weekday, start) })
  return (
    <div
      ref={setNodeRef}
      className={[
        'day-column__slot',
        start % 60 !== 0 ? 'day-column__slot--half' : '',
        outOfBounds ? 'day-column__slot--out-of-bounds' : '',
        isOver ? 'day-column__slot--over' : '',
      ].filter(Boolean).join(' ')}
      data-slot-start={start}
    />
  )
}

export function DayColumn({
  routine, weekday, instances, templatesById, gridBounds,
  editingInstanceId, pulseTemplateId, selection, movingIds, nowTop, isToday,
  onSelectInstance, onAdditiveSelectInstance, onRangeSelectInstance,
}: DayColumnProps) {
  const own = dayBounds(routine, weekday)
  const forDay = instances.filter((i) => i.weekday === weekday)

  return (
    <div className="day-column" data-weekday={weekday} data-testid={`day-column-${weekday}`}>
      {slotStarts(gridBounds).map((start) => (
        <SlotCell
          key={start}
          weekday={weekday}
          start={start}
          outOfBounds={start < own.start || start >= own.end}
        />
      ))}

      {nowTop != null && (
        <div
          className={`now-line${isToday ? ' now-line--today' : ''}`}
          style={{ top: `${nowTop}px` }}
          data-testid={isToday ? 'now-line-today' : undefined}
        />
      )}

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
            editing={editingInstanceId === instance.id}
            pulsing={pulseTemplateId != null && instance.templateId === pulseTemplateId}
            selected={selection?.includes(instance.id)}
            moving={movingIds?.includes(instance.id)}
            onSelect={onSelectInstance}
            onAdditiveSelect={onAdditiveSelectInstance}
            onRangeSelect={onRangeSelectInstance}
          />
        )
      })}
    </div>
  )
}
