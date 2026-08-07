import { DndContext } from '@dnd-kit/core'
import { useEffect, useMemo, useState } from 'react'
import { useUi } from '@/app/store'
import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import { localNow } from '@/domain/now'
import { format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template, type Weekday } from '@/domain/types'
import { InstanceBlock } from '@/ui/grid/InstanceBlock'
import { ROW_HEIGHT, slotStarts, topFor } from '@/ui/grid/geometry'
import { SlotSheet } from '@/ui/suggester/SlotSheet'
import { NowBanner } from './NowBanner'
import './phone.css'

export type PhoneWeekProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  initialWeekday: Weekday
  onSelectInstance?: (instanceId: string) => void
}

export function PhoneWeek({
  routine, templates, instances, initialWeekday, onSelectInstance,
}: PhoneWeekProps) {
  const [weekday, setWeekday] = useState<Weekday>(initialWeekday)
  const [slot, setSlot] = useState<Min | null>(null)

  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates])
  const bounds = dayBounds(routine, weekday)
  const forDay = instances.filter((i) => i.weekday === weekday)

  // Parenthesised deliberately: `as` binds tighter than `%`, so dropping the
  // outer parens would assert on the literal 7 instead of the result.
  const step = (delta: number) => setWeekday(((((weekday + delta) % 7) + 7) % 7) as Weekday)

  // The "now" line, same as the desktop grid: recompute each minute so it
  // creeps down the day. Faint on the days it is only a reference for, solid
  // with its clock on today.
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  const now = localNow(routine.timezone)
  const isToday = now.weekday === weekday
  const nowVisible = now.nowMin >= bounds.start && now.nowMin < bounds.end
  const nowTop = nowVisible ? topFor(bounds, now.nowMin as Min) : null

  return (
    // No drag-and-drop on the phone — the context is only here because
    // InstanceBlock's useDraggable (disabled) still wants an ancestor.
    <DndContext>
      {/* Same contract as WeekGrid: the row height comes from geometry.ts, where
          the block positions are computed from it. */}
      <div className="phone" style={{ ['--row-height' as string]: `${ROW_HEIGHT}px` }}>
        <NowBanner routine={routine} instances={instances} templatesById={templatesById} />

        <div className="phone__nav">
          <button type="button" aria-label="previous day" onClick={() => step(-1)}>‹</button>
          <h2>{WEEKDAY_LABELS[weekday]}</h2>
          <button type="button" aria-label="next day" onClick={() => step(1)}>›</button>
        </div>

        <div className="phone__day">
          {slotStarts(bounds).map((start) => (
            <button
              key={start}
              type="button"
              className="phone__slot"
              data-testid={`slot-${weekday}-${start}`}
              onClick={() => setSlot(start)}
            >
              {format(start)}
            </button>
          ))}

          {assignLanes(forDay).map(({ instance, lane, lanes }) => {
            const template = templatesById.get(instance.templateId)
            if (!template) return null
            return (
              <InstanceBlock
                key={instance.id}
                instance={instance}
                template={template}
                bounds={bounds}
                lane={lane}
                lanes={lanes}
                // Touch: tapping opens the instance sheet, which carries the
                // move and resize controls the drag gestures used to.
                draggable={false}
                onSelect={onSelectInstance}
              />
            )
          })}

          {/* Last, so it draws over the blocks it crosses. */}
          {nowTop != null && (
            <>
              <div
                className={`now-line${isToday ? ' now-line--today' : ''}`}
                style={{ top: `${nowTop}px` }}
                data-testid={isToday ? 'now-line-today' : undefined}
              />
              {isToday && (
                <div className="phone__now-chip" style={{ top: `${nowTop}px` }} data-testid="now-chip">
                  {format(now.nowMin as Min)}
                </div>
              )}
            </>
          )}
        </div>

        {slot !== null && (
          <SlotSheet
            routine={routine}
            weekday={weekday}
            startMin={slot}
            templates={templates}
            instances={instances}
            onClose={() => setSlot(null)}
            onCreate={(name) => {
              // The dialog belongs to the overlay layer, not to the sheet, so
              // the sheet steps aside and hands the slot and the typed name on.
              setSlot(null)
              useUi.getState().open({ kind: 'new-template', at: { weekday, startMin: slot }, name })
            }}
          />
        )}
      </div>
    </DndContext>
  )
}
