import { useCallback, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { useUi } from '@/app/store'

// Presses on a control keep their own behaviour; only bare panel chrome drags.
const INTERACTIVE = 'button, input, select, textarea, a, [role="button"]'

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

      const move = (e: globalThis.PointerEvent) =>
        setOffset({ x: baseX + (e.clientX - startX), y: baseY + (e.clientY - startY) })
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
    style: { transform: `translate(${offset.x}px, ${offset.y}px)`, touchAction: 'none', userSelect: 'none' },
  }
}
