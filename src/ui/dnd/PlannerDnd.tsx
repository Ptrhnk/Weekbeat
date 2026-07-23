import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import { performDrop } from './useDropAction'

export type PlannerDndProps = {
  routineId: string
  children: ReactNode
}

export function PlannerDnd({ routineId, children }: PlannerDndProps) {
  const [activeLabel, setActiveLabel] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A small activation distance keeps clicks (open the editor) distinct from drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onDragStart(event: DragStartEvent) {
    setError(null)
    // Draggables supply their own label via `data`, so the overlay never has to
    // reach back into the DOM for it.
    const label = event.active.data.current?.['label']
    setActiveLabel(typeof label === 'string' ? label : 'Moving…')
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveLabel(null)
    const result = await performDrop(routineId, String(event.active.id), event.over ? String(event.over.id) : null)
    if (!result.ok) setError(result.message)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveLabel(null)}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {activeLabel ? <div className="drag-ghost">{activeLabel}</div> : null}
      </DragOverlay>
      {error && (
        <div className="drop-error" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </DndContext>
  )
}
