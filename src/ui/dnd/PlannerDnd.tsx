import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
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
  const templateSelection = useUi((s) => s.templateSelection)
  const showToast = useUi((s) => s.showToast)
  const setDraggingId = useUi((s) => s.setDraggingId)

  // Holding Alt/Option turns a drag into a duplicate. The ref is read at drop
  // time; the state drives the copy badge; the body class drives the copy cursor.
  const altRef = useRef(false)
  const [altActive, setAltActive] = useState(false)
  useEffect(() => {
    const set = (alt: boolean) => {
      if (altRef.current === alt) return
      altRef.current = alt
      setAltActive(alt)
      document.body.classList.toggle('alt-drag', alt)
    }
    const fromKey = (event: KeyboardEvent) => set(event.altKey)
    // Key events only arrive while the document holds focus, so a drag begun
    // after clicking in from another window — or one where the key went down
    // before the click — could run on a stale ref. Every pointer event carries
    // the live modifier state instead, and the drag's own pointermove/pointerup
    // stream keeps the ref honest right up to the drop. Capture phase so the
    // final pointerup lands here before dnd-kit turns it into onDragEnd.
    const fromPointer = (event: PointerEvent) => set(event.altKey)
    window.addEventListener('keydown', fromKey)
    window.addEventListener('keyup', fromKey)
    window.addEventListener('pointerdown', fromPointer, true)
    window.addEventListener('pointermove', fromPointer, true)
    window.addEventListener('pointerup', fromPointer, true)
    return () => {
      window.removeEventListener('keydown', fromKey)
      window.removeEventListener('keyup', fromKey)
      window.removeEventListener('pointerdown', fromPointer, true)
      window.removeEventListener('pointermove', fromPointer, true)
      window.removeEventListener('pointerup', fromPointer, true)
      document.body.classList.remove('alt-drag')
    }
  }, [])

  // A small activation distance keeps clicks (open the editor) distinct from drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onDragStart(event: DragStartEvent) {
    setError(null)
    setDropRect(null)
    // No modifier read here: the pointerdown that started this drag already went
    // through the capture listener above.
    // Draggables supply their own render data, so the overlay never has to reach
    // back into the DOM.
    setActiveDrag((event.active.data.current as DragData) ?? { label: 'Moving…' })
    const source = decodeDrag(String(event.active.id))
    setDraggingId(source?.kind === 'instance' ? source.instanceId : null)
  }

  function onDragMove(event: DragMoveEvent) {
    // Only over a grid slot: a template dragged onto another card is a palette
    // reorder, and outlining a duration there would be nonsense.
    const overSlot = event.over && decodeSlot(String(event.over.id))
    if (overSlot && event.over) {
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

    // An instance dropped on a slot moves (or, with Alt held, duplicates). When
    // it belongs to a 2+ selection the whole group goes; otherwise just it. Both
    // are all-or-nothing and shift by the grabbed block's delta.
    const target = decodeSlot(overId)
    if (active?.kind === 'instance' && target) {
      const isGroup = selection.length > 1 && selection.includes(active.instanceId)
      const ids = isGroup ? selection : [active.instanceId]
      const origin = await repo.getInstance(active.instanceId)
      const dWeekday = target.weekday - origin.weekday
      const dStart = target.startMin - origin.startMin
      try {
        if (altRef.current) await repo.copyInstances(ids, dWeekday, dStart)
        else await repo.moveInstances(ids, dWeekday, dStart)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
      return
    }

    // Everything else — a template placed onto a slot.
    const result = await performDrop(routineId, activeId, overId, templateSelection)
    if (!result.ok) { setError(result.message); return }
    if (result.added && result.added > 1) {
      showToast(
        result.skipped
          ? `Added ${result.added} activities — ${result.skipped} did not fit before the day ends`
          : `Added ${result.added} activities`,
      )
    } else if (result.skipped) {
      showToast(`${result.skipped} did not fit before the day ends`)
    }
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
      {activeDrag && dropRect && (
        // Sized to what is being dragged, not to the 30-minute slot it is aimed
        // at: the indicator marks the space the activity will occupy, and a
        // 3-hour block landing behind a one-row outline told you nothing about
        // what it was about to cover. A template outlines its default length.
        <div
          className="drop-indicator"
          style={{
            top: dropRect.top,
            left: dropRect.left,
            width: dropRect.width,
            height: activeDrag.heightPx ?? ROW_HEIGHT,
          }}
        />
      )}
      <DragOverlay dropAnimation={null}>
        {activeDrag && activeDrag.kind === 'instance' ? (
          <div
            className="drag-ghost drag-ghost--block"
            style={{ height: activeDrag.heightPx, ['--c' as string]: activeDrag.color }}
          >
            {altActive && <span className="drag-ghost__copy" aria-hidden>＋</span>}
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
