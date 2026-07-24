import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import * as repo from '@/data/repo'
import { useUi } from '@/app/store'
import { ROW_HEIGHT } from '@/ui/grid/geometry'
import { Icon } from '@/ui/icons/icons'
import { nearestByTop, type Droppableish } from './collision'
import { decodeDrag, decodeSlot } from './ids'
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
  // `collisionRect` is the live translated rect of the dragged element — the same
  // input the built-in detectors use. (`active.rect.current.translated` can be
  // stale/null and must not be used here.)
  const rect = args.collisionRect
  if (String(args.active.id).startsWith('instance:') && rect) {
    const droppables: Droppableish[] = []
    args.droppableRects.forEach((r, id) => droppables.push({ id, rect: r }))
    const id = nearestByTop(droppables, { top: rect.top, left: rect.left, right: rect.right })
    if (id != null) return [{ id }]
  }
  return pointerWithin(args)
}

export function PlannerDnd({ routineId, children }: PlannerDndProps) {
  const [activeDrag, setActiveDrag] = useState<DragData | null>(null)
  const [dropRect, setDropRect] = useState<DropRect | null>(null)
  const [error, setError] = useState<string | null>(null)
  const selection = useUi((s) => s.selection)
  const setDraggingId = useUi((s) => s.setDraggingId)

  // A small activation distance keeps clicks (open the editor) distinct from drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onDragStart(event: DragStartEvent) {
    setError(null)
    setDropRect(null)
    // Draggables supply their own render data, so the overlay never has to reach
    // back into the DOM.
    setActiveDrag((event.active.data.current as DragData) ?? { label: 'Moving…' })
    const source = decodeDrag(String(event.active.id))
    setDraggingId(source?.kind === 'instance' ? source.instanceId : null)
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
    setDraggingId(null)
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

    // Dragging one block of a group (2+ selected, the grabbed one among them)
    // moves the whole group by the grabbed block's delta, all-or-nothing.
    const target = decodeSlot(overId)
    if (active?.kind === 'instance' && target && selection.length > 1 && selection.includes(active.instanceId)) {
      const origin = await repo.getInstance(active.instanceId)
      try {
        await repo.moveInstances(selection, target.weekday - origin.weekday, target.startMin - origin.startMin)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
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
      onDragCancel={() => { setActiveDrag(null); setDropRect(null); setDraggingId(null) }}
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
            {activeDrag.icon && <Icon name={activeDrag.icon} size={15} />} {activeDrag.name}
          </div>
        ) : activeDrag ? (
          <div className="drag-ghost">
            {activeDrag.icon
              ? <><Icon name={activeDrag.icon} size={15} /> {activeDrag.name}</>
              : activeDrag.label}
          </div>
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
