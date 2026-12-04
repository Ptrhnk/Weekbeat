import { useCallback, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { useUi } from '@/app/store'

// Presses on a control keep their own behaviour; only bare panel chrome drags.
// `data-no-drag` marks text the user should be able to select, like a note.
const INTERACTIVE = 'button, input, select, textarea, a, [role="button"], [data-no-drag]'

/**
 * Makes a floating panel draggable by pressing and holding anywhere on it
 * except its buttons and inputs. Returns props to spread on the panel element.
 *
 * The offset lives in the shared store, not local state, so a position the user
 * dragged to survives closing one panel and opening another.
 *
 * Movement is tracked through window listeners rather than pointer capture, so
 * it works the same in jsdom as in the browser.
 */
export function usePanelDrag(): { onPointerDown: (event: PointerEvent<HTMLElement>) => void; style: CSSProperties } {
  const offset = useUi((s) => s.panelOffset)
  const setOffset = useUi((s) => s.setPanelOffset)
  // Holds the in-flight drag listeners so an unmount mid-drag can tear them down —
  // otherwise a leaked listener would keep writing to the shared offset.
  const active = useRef<{ move: (e: globalThis.PointerEvent) => void; up: () => void } | null>(null)

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest(INTERACTIVE)) return
      event.preventDefault()
      const startX = event.clientX
      const startY = event.clientY
      const baseX = offset.x
      const baseY = offset.y

      // The panel's on-screen box, and its layout box with the offset removed, so
      // the drag can be clamped to keep it inside the viewport.
      const panel = (event.currentTarget ?? event.target) as HTMLElement
      const rect = panel.getBoundingClientRect()
      const origin = { left: rect.left - baseX, top: rect.top - baseY, width: rect.width, height: rect.height }
      const clamp = (v: number, min: number, max: number) =>
        max <= min ? min : Math.min(Math.max(v, min), max)

      const move = (e: globalThis.PointerEvent) =>
        setOffset({
          x: clamp(baseX + (e.clientX - startX), -origin.left, window.innerWidth - origin.left - origin.width),
          y: clamp(baseY + (e.clientY - startY), -origin.top, window.innerHeight - origin.top - origin.height),
        })
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        active.current = null
      }
      active.current = { move, up }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    },
    [offset, setOffset],
  )

  useEffect(() => () => active.current?.up(), [])

  return {
    onPointerDown,
    style: {
      // The -50%,-50% centres the fixed panel; the offset is the drag on top.
      transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
      touchAction: 'none',
      userSelect: 'none',
    },
  }
}
