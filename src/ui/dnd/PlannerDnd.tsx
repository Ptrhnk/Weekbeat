import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import * as repo from '@/data/repo'
import { ROW_HEIGHT } from '@/ui/grid/geometry'
import { nearestByTop, type Droppableish } from './collision'
import { decodeDrag } from './ids'
import { performDrop } from './useDropAction'
import './dnd.css'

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

type DropRect = { top: number; left: number; width: number }

/**
 * Instance drags choose their landing slot by the block's TOP edge (not the
 * cursor), so the drop indicator is stable and the drop lands where it shows.
 * Template drags keep the default pointer-based detection.
 */
const collision: CollisionDetection = (args) => {
  const translated = args.active.rect.current.translated
  if (String(args.active.id).startsWith('instance:') && translated) {
    const droppables: Droppableish[] = []
    args.droppableRects.forEach((rect, id) => droppables.push({ id, rect }))
    const id = nearestByTop(droppables, { top: translated.top, left: translated.left, right: translated.right })
    if (id != null) return [{ id }]
  }
  return pointerWithin(args)
}

export function PlannerDnd({ routineId, children }: PlannerDndProps) {
  const [activeDrag, setActiveDrag] = useState<DragData | null>(null)
  const [dropRect, setDropRect] = useState<DropRect | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A small activation distance keeps clicks (open the editor) distinct from drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onDragStart(event: DragStartEvent) {
    setError(null)
    setDropRect(null)
    // Draggables supply their own render data, so the overlay never has to reach
    // back into the DOM.
    setActiveDrag((event.active.data.current as DragData) ?? { label: 'Moving…' })
  }

  function onDragMove(event: DragMoveEvent) {
    const data = event.active.data.current as DragData | undefined
    if (data?.kind === 'instance' && event.over) {
      const r = event.over.rect
      setDropRect({ top: r.top, left: r.left, width: r.width })
    } else {
      setDropRect(null)
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveDrag(null)
    setDropRect(null)
    const activeId = String(event.active.id)
    const overId = event.over ? String(event.over.id) : null
    if (!overId) return

    // A template dropped onto another template reorders the palette; anything
    // else (template or instance onto a grid slot) is a placement.
    const active = decodeDrag(activeId)
    const over = decodeDrag(overId)
    if (active?.kind === 'template' && over?.kind === 'template') {
      await repo.moveTemplateOrder(active.templateId, over.templateId)
      return
    }

    const result = await performDrop(routineId, activeId, overId)
    if (!result.ok) setError(result.message)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => { setActiveDrag(null); setDropRect(null) }}
    >
      {children}
      {activeDrag?.kind === 'instance' && dropRect && (
        <div
          className="drop-indicator"
          style={{ top: dropRect.top, left: dropRect.left, width: dropRect.width, height: ROW_HEIGHT }}
        />
      )}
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
