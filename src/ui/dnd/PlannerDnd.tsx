import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import { performDrop } from './useDropAction'

export type PlannerDndProps = {
  routineId: string
  children: ReactNode
}

type DragData = {
  label?: string
  kind?: string
  color?: string
  heightPx?: number
  icon?: string
  name?: string
}

export function PlannerDnd({ routineId, children }: PlannerDndProps) {
  const [activeDrag, setActiveDrag] = useState<DragData | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A small activation distance keeps clicks (open the editor) distinct from drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onDragStart(event: DragStartEvent) {
    setError(null)
    // Draggables supply their own render data, so the overlay never has to reach
    // back into the DOM.
    setActiveDrag((event.active.data.current as DragData) ?? { label: 'Moving…' })
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveDrag(null)
    const result = await performDrop(routineId, String(event.active.id), event.over ? String(event.over.id) : null)
    if (!result.ok) setError(result.message)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveDrag(null)}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {activeDrag && activeDrag.kind === 'instance' ? (
          <div
            className="drag-ghost drag-ghost--block"
            style={{ height: activeDrag.heightPx, background: activeDrag.color }}
          >
            {activeDrag.icon} {activeDrag.name}
          </div>
        ) : activeDrag ? (
          <div className="drag-ghost">{activeDrag.label}</div>
        ) : null}
      </DragOverlay>
      {error && (
        <div className="drop-error" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </DndContext>
  )
}
