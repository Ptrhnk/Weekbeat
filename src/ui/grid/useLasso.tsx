import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

type Rect = { x0: number; y0: number; x1: number; y1: number }

/**
 * Rubber-band selection over the grid. Press on empty grid space and drag: every
 * instance block whose box the marquee touches is selected on release. A press
 * that barely moves is treated as a click on empty space and clears the selection.
 */
/** The empty grid slot a click landed on, or null when it wasn't a placeable cell. */
type SlotHit = { weekday: number; startMin: number } | null

function slotOf(target: HTMLElement): SlotHit {
  const cell = target.closest<HTMLElement>('.day-column__slot')
  if (!cell || cell.classList.contains('day-column__slot--out-of-bounds')) return null
  const startMin = Number(cell.dataset.slotStart)
  const weekday = Number(cell.closest<HTMLElement>('.day-column')?.dataset.weekday)
  return Number.isFinite(weekday) && Number.isFinite(startMin) ? { weekday, startMin } : null
}

export function useLasso(
  onSelect: (ids: string[]) => void,
  /** A click (not a drag) on empty grid space; carries the slot if one was hit. */
  onEmptyClick?: (slot: SlotHit) => void,
): {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  marquee: ReactNode
} {
  const [rect, setRect] = useState<Rect | null>(null)
  const container = useRef<HTMLElement | null>(null)

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    // Let blocks, their handles and any panel keep their own press behaviour.
    if (target.closest('[data-instance-id], [data-editable], button, input, select')) return

    container.current = event.currentTarget
    const start = { x0: event.clientX, y0: event.clientY, x1: event.clientX, y1: event.clientY }
    setRect(start)

    const move = (e: globalThis.PointerEvent) => setRect({ ...start, x1: e.clientX, y1: e.clientY })
    const up = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setRect(null)

      const minX = Math.min(start.x0, e.clientX)
      const maxX = Math.max(start.x0, e.clientX)
      const minY = Math.min(start.y0, e.clientY)
      const maxY = Math.max(start.y0, e.clientY)

      // A tiny drag is a click on empty space. Hand the caller the slot it landed
      // on (if any) so it can open the create flow there; falls back to clearing.
      if (maxX - minX < 4 && maxY - minY < 4) {
        if (onEmptyClick) onEmptyClick(slotOf(target))
        else onSelect([])
        return
      }

      const ids: string[] = []
      const blocks = container.current?.querySelectorAll<HTMLElement>('[data-instance-id]') ?? []
      for (const block of blocks) {
        const b = block.getBoundingClientRect()
        const hits = !(b.right < minX || b.left > maxX || b.bottom < minY || b.top > maxY)
        if (hits) ids.push(block.dataset.instanceId!)
      }
      onSelect(ids)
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
