import { useDroppable } from '@dnd-kit/core'
import type { PendingPlacement } from '@/app/store'
import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import { format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template, type Weekday } from '@/domain/types'
import { encodeSlot } from '@/ui/dnd/ids'
import { InstanceBlock } from './InstanceBlock'
import { heightFor, isOddSlot, slotStarts, topFor, type Bounds } from './geometry'

export type DayColumnProps = {
  routine: Routine
  weekday: Weekday
  instances: Instance[]
  templatesById: Map<string, Template>
  /** Union bounds across the week, so all seven columns share one row grid. */
  gridBounds: Bounds
  editingInstanceId?: string
  pulseTemplateId?: string
  pendingPlacement?: PendingPlacement | null
  selection?: string[]
  movingIds?: string[]
  /** Instances outside the week's rhythm, drawn to be found. */
  standoutIds?: Set<string>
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
        isOddSlot(start) ? 'day-column__slot--odd-slot' : '',
        outOfBounds ? 'day-column__slot--out-of-bounds' : '',
        isOver ? 'day-column__slot--over' : '',
      ].filter(Boolean).join(' ')}
      data-slot-start={start}
    >
      {/* Day + time, revealed on hover of an empty cell for orientation. */}
      {!outOfBounds && (
        <span className="day-column__slot-time">{WEEKDAY_LABELS[weekday]} {format(start)}</span>
      )}
    </div>
  )
}

export function DayColumn({
  routine, weekday, instances, templatesById, gridBounds,
  editingInstanceId, pulseTemplateId, pendingPlacement, selection, movingIds, standoutIds, nowTop, isToday,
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

      {pendingPlacement?.weekday === weekday && (
        <div
          className="placement-outline"
          data-testid={`placement-outline-${weekday}`}
          style={{
            top: `${topFor(gridBounds, pendingPlacement.startMin as Min)}px`,
            height: `${heightFor(pendingPlacement.durationMin)}px`,
          }}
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
          standout={standoutIds?.has(instance.id)}
            onSelect={onSelectInstance}
            onAdditiveSelect={onAdditiveSelectInstance}
            onRangeSelect={onRangeSelectInstance}
          />
        )
      })}
    </div>
  )
}
