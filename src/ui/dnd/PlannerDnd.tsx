import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { useUi, type DragTargets } from '@/app/store'
import { ROW_HEIGHT } from '@/ui/grid/geometry'
import { Icon } from '@/ui/icons/icons'
import { nearestByTop, type Droppableish } from './collision'
import { clampDelta, snapDelta, type Rect } from './dragMath'
import { decodeDrag, decodeSlot } from './ids'
import { isStandIn } from '@/ui/grid/DayColumn'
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

/** What an instance drag carries, measured once when it is picked up. */
type Carry = {
  ids: string[]
  /** The union of the carried blocks' boxes. */
  carried: Rect
  /** The union of the day columns: the carried blocks stay inside it. */
  area: Rect
  /** Where each carried block sits, so the drop knows its targets. */
  origins: Map<string, { weekday: number; startMin: number }>
}

const union = (rects: Rect[]): Rect => ({
  left: Math.min(...rects.map((r) => r.left)),
  top: Math.min(...rects.map((r) => r.top)),
  right: Math.max(...rects.map((r) => r.right)),
  bottom: Math.max(...rects.map((r) => r.bottom)),
})

/** The pointer's offset, which `[data-dragging]` blocks are drawn at (grid.css). */
function setOffset(x: number, y: number) {
  const grid = document.querySelector<HTMLElement>('.week-grid')
  grid?.style.setProperty('--drag-x', `${x}px`)
  grid?.style.setProperty('--drag-y', `${y}px`)
}

function measure(ids: string[]): Carry | null {
  const found = ids.flatMap((id) => {
    const el = document.querySelector<HTMLElement>(`[data-instance-id="${id}"]`)
    return el ? [{ id, el }] : []
  })
  const columns = [...document.querySelectorAll('.day-column')].map((c) => c.getBoundingClientRect())
  if (found.length === 0 || columns.length === 0) return null
  return {
    ids: found.map((f) => f.id),
    carried: union(found.map((f) => f.el.getBoundingClientRect())),
    area: union(columns),
    origins: new Map(found.map(({ id, el }) => [id, {
      weekday: Number(el.closest<HTMLElement>('.day-column')?.dataset.weekday),
      startMin: Number(el.dataset.instanceStart),
    }])),
  }
}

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
  // time; the body class drives the copy cursor. Mid-drag the key also
  // switches the grid between moving the originals and carrying stand-ins.
  const altRef = useRef(false)
  const columnWidth = useRef(0)
  const carry = useRef<Carry | null>(null)
  /** The move drawn on the grid, which is also the move the drop performs. */
  const shiftRef = useRef<{ ids: string[]; dWeekday: number; dStart: number } | null>(null)
  useEffect(() => {
    const set = (alt: boolean) => {
      if (altRef.current === alt) return
      altRef.current = alt
      document.body.classList.toggle('alt-drag', alt)
      const ui = useUi.getState()
      if (carry.current && ui.dragShift && !ui.dragShift.settling) ui.setDragShift({ ...ui.dragShift, copy: alt })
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
    carry.current = null
    setDragShift(null)

    // An instance drag is under way from the moment it is picked up: the
    // carried blocks follow the pointer from here, by the grid's offset.
    const active = decodeDrag(String(event.active.id))
    if (active?.kind !== 'instance') return
    const isGroup = selection.length > 1 && selection.includes(active.instanceId)
    carry.current = measure(isGroup ? selection : [active.instanceId])
    if (!carry.current) return
    setOffset(0, 0)
    const shift = { ids: carry.current.ids, dWeekday: 0, dStart: 0 }
    shiftRef.current = shift
    setDragShift({ ...shift, copy: altRef.current })
  }

  function onDragMove(event: DragMoveEvent) {
    // Only over a grid slot: a template dragged onto another card is a palette
    // reorder, and outlining a duration there would be nonsense.
    const overSlot = event.over && decodeSlot(String(event.over.id))
    const active = decodeDrag(String(event.active.id))

    // An instance drag moves the block itself, freely, under the pointer: no
    // ghost floating over the week, no landing outline underneath. The offset
    // goes straight to CSS, so a pointer move re-renders nothing; the store
    // hears only when the slot it would land on changes, for its time line.
    //
    // The delta comes from the pointer, not from what the drag is over: the
    // dragged block is in the DOM dnd-kit measures its collisions against, so
    // asking "which slot am I over?" would feed the answer back into itself.
    if (active?.kind === 'instance') {
      const c = carry.current
      setDropRect(null)
      if (!c) return
      const d = clampDelta(event.delta, c.carried, c.area)
      setOffset(d.x, d.y)
      const { dWeekday, dStart } = snapDelta(d, columnWidth.current)
      const prev = shiftRef.current
      if (prev && prev.dWeekday === dWeekday && prev.dStart === dStart) return
      shiftRef.current = { ids: c.ids, dWeekday, dStart }
      setDragShift({ ...shiftRef.current, copy: altRef.current })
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
      const c = carry.current
      shiftRef.current = null
      carry.current = null
      // Let go where it started: the block glides home from under the pointer.
      // The offset stays on the grid: it only applies to [data-dragging], and
      // the glide measures the block where it was dropped from it.
      if (!shift || !c || (shift.dWeekday === 0 && shift.dStart === 0)) { clearShift(); return }
      const { ids, dWeekday, dStart } = shift
      const targets: DragTargets = Object.fromEntries(ids.flatMap((id) => {
        const at = c.origins.get(id)
        return at ? [[id, { weekday: at.weekday + dWeekday, startMin: at.startMin + dStart }]] : []
      }))
      // Settle first, so the blocks (or a copy's stand-ins) glide into their
      // slots while the write is on its way. App stops drawing them once the
      // stored rows arrive (dragMath's `landed`).
      // A copy remembers what was on the board, so its new rows can be told
      // from rows of the same activity already at the target.
      const known = altRef.current
        ? [...document.querySelectorAll<HTMLElement>('[data-instance-id]')]
          .map((el) => el.dataset.instanceId!).filter((id) => !isStandIn(id))
        : undefined
      settleDragShift(targets, known)
      try {
        if (altRef.current) await record('Copy', () => repo.copyInstances(ids, dWeekday, dStart))
        else await record('Move', () => repo.moveInstances(ids, dWeekday, dStart))
      } catch (e) {
        // Refused: the blocks glide home, or a copy's stand-ins fade out.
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
        // The blocks glide home from under the pointer.
        setActiveDrag(null); setDropRect(null); shiftRef.current = null; carry.current = null; setDragShift(null)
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
