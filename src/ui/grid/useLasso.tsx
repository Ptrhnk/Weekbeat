import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

type Rect = { x0: number; y0: number; x1: number; y1: number }

/**
 * Rubber-band selection over the grid. Press on empty grid space and drag: every
 * instance block whose box the marquee touches is selected live as it grows. A
 * press that barely moves is treated as a click on empty space instead.
 */
/** The empty grid slot a click landed on, or null when it wasn't a placeable cell. */
type SlotHit = { weekday: number; startMin: number } | null

const TINY = 4 // px; below this on both axes a drag counts as a click, not a lasso

function slotOf(target: HTMLElement): SlotHit {
  const cell = target.closest<HTMLElement>('.day-column__slot')
  if (!cell || cell.classList.contains('day-column__slot--out-of-bounds')) return null
  const startMin = Number(cell.dataset.slotStart)
  const weekday = Number(cell.closest<HTMLElement>('.day-column')?.dataset.weekday)
  return Number.isFinite(weekday) && Number.isFinite(startMin) ? { weekday, startMin } : null
}

export function useLasso(
  onSelect: (ids: string[]) => void,
  /**
   * A click (not a drag) on empty grid space; carries the slot if one was hit,
   * and whether Cmd/Ctrl was down on release — which is what separates "create
   * here" from a bare click.
   */
  onEmptyClick?: (slot: SlotHit, withModifier: boolean) => void,
): {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  marquee: ReactNode
} {
  const [rect, setRect] = useState<Rect | null>(null)

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    // Let blocks, their handles and any panel keep their own press behaviour.
    if (target.closest('[data-instance-id], [data-editable], button, input, select')) return

    const start = { x0: event.clientX, y0: event.clientY, x1: event.clientX, y1: event.clientY }
    setRect(start)

    // Snapshot every block's box once; they don't move during the lasso, so we can
    // hit-test against these on each pointermove without touching the DOM again.
    const boxes = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-instance-id]')]
      .map((el) => ({ id: el.dataset.instanceId!, r: el.getBoundingClientRect() }))

    // Emit only when the hit set actually changes, so a growing marquee doesn't
    // re-render the grid on every pixel.
    let lastKey = ''
    const emit = (x1: number, y1: number) => {
      const minX = Math.min(start.x0, x1), maxX = Math.max(start.x0, x1)
      const minY = Math.min(start.y0, y1), maxY = Math.max(start.y0, y1)
      const ids: string[] = []
      for (const b of boxes) {
        if (!(b.r.right < minX || b.r.left > maxX || b.r.bottom < minY || b.r.top > maxY)) ids.push(b.id)
      }
      const key = ids.join(',')
      if (key === lastKey) return
      lastKey = key
      onSelect(ids)
    }

    const isDrag = (x1: number, y1: number) =>
      Math.abs(x1 - start.x0) >= TINY || Math.abs(y1 - start.y0) >= TINY

    const move = (e: globalThis.PointerEvent) => {
      setRect({ ...start, x1: e.clientX, y1: e.clientY })
      if (isDrag(e.clientX, e.clientY)) emit(e.clientX, e.clientY) // live selection
    }
    const up = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setRect(null)

      // A press that never became a drag is a click on empty space: hand the caller
      // the slot it landed on (create flow), or clear.
      if (!isDrag(e.clientX, e.clientY)) {
        // Read the modifier off the release, not the press: holding ⌘ after
        // pressing still reads as an intent to create.
        if (onEmptyClick) onEmptyClick(slotOf(target), e.metaKey || e.ctrlKey)
        else onSelect([])
        return
      }
      emit(e.clientX, e.clientY) // final set (usually already emitted mid-drag)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const marquee = rect ? (
    <div
      className="lasso"
      style={{
        position: 'fixed',
        left: Math.min(rect.x0, rect.x1),
        top: Math.min(rect.y0, rect.y1),
        width: Math.abs(rect.x1 - rect.x0),
        height: Math.abs(rect.y1 - rect.y0),
      }}
    />
  ) : null

  return { onPointerDown, marquee }
}
