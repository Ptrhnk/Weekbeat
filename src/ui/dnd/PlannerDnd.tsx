import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { useUi } from '@/app/store'
import { ROW_HEIGHT } from '@/ui/grid/geometry'
import { Icon } from '@/ui/icons/icons'
import { nearestByTop, type Droppableish } from './collision'
import { SLOT } from '@/domain/time'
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
  /** Instance drags only: where the grabbed block currently sits. */
  weekday?: number
  startMin?: number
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
  const setDragShift = useUi((s) => s.setDragShift)
  const settleDragShift = useUi((s) => s.settleDragShift)

  // Holding Alt/Option turns a drag into a duplicate. The ref is read at drop
  // time; the body class drives the copy cursor, which is now the only thing
  // announcing the mode — the badge lived on the instance ghost, and instances
  // no longer have one.
  const altRef = useRef(false)
  const columnWidth = useRef(0)
  /** The move drawn on the grid, which is also the move the drop performs. */
  const shiftRef = useRef<{ ids: string[]; dWeekday: number; dStart: number } | null>(null)
  useEffect(() => {
    const set = (alt: boolean) => {
      if (altRef.current === alt) return
      altRef.current = alt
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
    // One column's width, measured once, so the horizontal delta can be read in
    // days. Measuring per move would read a grid that is being redrawn.
    const column = document.querySelector('.day-column')
    columnWidth.current = column ? column.getBoundingClientRect().width : 0
    // No modifier read here: the pointerdown that started this drag already went
    // through the capture listener above.
    // Draggables supply their own render data, so the overlay never has to reach
    // back into the DOM.
    setActiveDrag((event.active.data.current as DragData) ?? { label: 'Moving…' })
    shiftRef.current = null
    setDragShift(null)
  }

  function onDragMove(event: DragMoveEvent) {
    // Only over a grid slot: a template dragged onto another card is a palette
    // reorder, and outlining a duration there would be nonsense.
    const overSlot = event.over && decodeSlot(String(event.over.id))
    const active = decodeDrag(String(event.active.id))

    // An instance drag moves the block itself, exactly as the arrow keys do:
    // no ghost floating over the week, no landing outline underneath, nothing
    // dimmed. The grid redraws the selection shifted by this delta.
    //
    // The delta comes from the pointer, not from what the drag is over. Moving
    // the real block changes the DOM that dnd-kit measures its collisions
    // against, so asking "which slot am I over?" feeds the answer back into
    // itself and the block chases its own tail. The pointer is the one thing
    // the redraw cannot move.
    if (active?.kind === 'instance') {
      const isGroup = selection.length > 1 && selection.includes(active.instanceId)
      const shift = {
        ids: isGroup ? selection : [active.instanceId],
        dWeekday: columnWidth.current > 0 ? Math.round(event.delta.x / columnWidth.current) : 0,
        dStart: Math.round(event.delta.y / ROW_HEIGHT) * SLOT,
      }
      shiftRef.current = shift
      setDragShift(shift.dWeekday === 0 && shift.dStart === 0 ? null : shift)
      setDropRect(null)
      return
    }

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
    // Held until the write lands, so the block does not snap back to where it
    // was for the frame between letting go and the store catching up.
    const clearShift = () => setDragShift(null)
    const activeId = String(event.active.id)
    const active = decodeDrag(activeId)
    const overId = event.over ? String(event.over.id) : null
    // An instance carries its own delta; everything else needs a target.
    if (!overId && active?.kind !== 'instance') { clearShift(); return }

    // A template dropped onto another template reorders the palette; anything
    // else (template or instance onto a grid slot) is a placement.
    const over = overId ? decodeDrag(overId) : null
    if (active?.kind === 'template' && over?.kind === 'template') {
      await record('Reorder activities', () => repo.moveTemplateOrder(active.templateId, over.templateId))
      clearShift()
      return
    }

    // An instance drop performs exactly the move the grid has been drawing —
    // the same delta, so what you let go of is what you get. When the grabbed
    // block belongs to a 2+ selection the whole group goes; both are
    // all-or-nothing.
    if (active?.kind === 'instance') {
      const shift = shiftRef.current
      if (!shift || (shift.dWeekday === 0 && shift.dStart === 0)) { clearShift(); return }
      const { ids, dWeekday, dStart } = shift
      try {
        if (altRef.current) {
          // A copy leaves the originals where they are, so there is nothing to
          // keep drawing once it lands.
          await record('Copy', () => repo.copyInstances(ids, dWeekday, dStart))
          clearShift()
          return
        }
        // Read before the write: these are the positions the grid is already
        // drawing, and what App waits for before it stops drawing them.
        const before = await Promise.all(ids.map((id) => repo.getInstance(id)))
        const targets = Object.fromEntries(before.map((i) => [i.id, {
          weekday: i.weekday + dWeekday,
          startMin: i.startMin + dStart,
        }]))
        await record('Move', () => repo.moveInstances(ids, dWeekday, dStart))
        // Stays on screen until the stored rows say so; App clears it then.
        settleDragShift(targets)
      } catch (e) {
        // Refused — the block belongs back where it was, immediately.
        setError(e instanceof Error ? e.message : String(e))
        clearShift()
      }
      return
    }

    // Everything else — a template placed onto a slot.
    clearShift()
    if (!overId) return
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
      onDragCancel={() => {
        setActiveDrag(null); setDropRect(null); shiftRef.current = null; setDragShift(null)
      }}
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
      {/* Only templates get a ghost. An instance is moved, not copied onto the
          cursor, so there is nothing to float. */}
      <DragOverlay dropAnimation={null}>
        {activeDrag && activeDrag.kind === 'instance' ? null : activeDrag ? (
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
