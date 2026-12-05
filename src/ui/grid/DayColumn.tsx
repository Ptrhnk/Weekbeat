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
  /** Activities with practice log entries, so their sessions show the log icon. */
  loggedTemplateIds?: Set<string>
  /** Union bounds across the week, so all seven columns share one row grid. */
  gridBounds: Bounds
  editingInstanceId?: string
  pulseTemplateId?: string
  pendingPlacement?: PendingPlacement | null
  selection?: string[]
  /** Pixel offset of the current-time line, or null when now is outside the grid. */
  nowTop?: number | null
  isToday?: boolean
  onSelectInstance?: (instanceId: string) => void
  onAdditiveSelectInstance?: (instanceId: string) => void
  onRangeSelectInstance?: (instanceId: string) => void
  /** Blocks being dragged, each with the start it would drop on. */
  landing?: Map<string, Min>
}

const STAND_IN = 'copy:'
/** The block an Option-drag carries in place of the original it copies. */
export const standInId = (id: string) => `${STAND_IN}${id}`
export const isStandIn = (id: string) => id.startsWith(STAND_IN)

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
  routine, weekday, instances, templatesById, loggedTemplateIds, gridBounds,
  editingInstanceId, pulseTemplateId, pendingPlacement, selection, nowTop, isToday,
  onSelectInstance, onAdditiveSelectInstance, onRangeSelectInstance, landing,
}: DayColumnProps) {
  const own = dayBounds(routine, weekday)
  const forDay = instances.filter((i) => i.weekday === weekday)
  // A stand-in still being dragged sits exactly on its original: it takes the
  // original's lane and stays out of the lane count. Once let go it is laid
  // out like any block, which shows how the copy will land.
  const floating = forDay.filter((i) => isStandIn(i.id) && landing?.has(i.id))
  const laid = assignLanes(forDay.filter((i) => !floating.includes(i)))
  const laneOf = new Map(laid.map((l) => [l.instance.id, l]))
  const drawn = [...laid, ...floating.flatMap((instance) => {
    const original = laneOf.get(instance.id.slice(STAND_IN.length))
    return original ? [{ instance, lane: original.lane, lanes: original.lanes }] : []
  })]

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

      {drawn.map(({ instance, lane, lanes }) => {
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
            hasLog={loggedTemplateIds?.has(instance.templateId)}
            editing={editingInstanceId === instance.id}
            pulsing={pulseTemplateId != null && instance.templateId === pulseTemplateId}
            selected={selection?.includes(instance.id)}
            dragging={landing?.has(instance.id)}
            landingStart={landing?.get(instance.id)}
            standIn={isStandIn(instance.id)}
            onSelect={onSelectInstance}
            onAdditiveSelect={onAdditiveSelectInstance}
            onRangeSelect={onRangeSelectInstance}
          />
        )
      })}
    </div>
  )
}
