import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import './context-menu.css'

export type ContextMenuItem = {
  label: ReactNode
  onSelect: () => void
  /** Draws it as the destructive one; it also sits last. */
  danger?: boolean
  disabled?: boolean
}

export type ContextMenuProps = {
  /** Where the pointer was, in viewport coordinates. */
  at: { x: number; y: number }
  label: string
  items: ContextMenuItem[]
  onClose: () => void
}

/**
 * A menu at the pointer. Closes on Escape, on a press anywhere else, and on
 * anything that moves the page out from under it (scroll, resize).
 *
 * Positioned fixed and nudged back inside the viewport after measuring, so a
 * card near the right or bottom edge still gets a whole menu.
 */
export function ContextMenu({ at, label, items, onClose }: ContextMenuProps) {
  const panel = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)

  useLayoutEffect(() => {
    const el = panel.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({
      x: Math.max(4, Math.min(at.x, window.innerWidth - width - 4)),
      y: Math.max(4, Math.min(at.y, window.innerHeight - height - 4)),
    })
  }, [at.x, at.y])

  useEffect(() => {
    function onDown(event: PointerEvent) {
      if (panel.current?.contains(event.target as Node)) return
      onClose()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.stopPropagation(); onClose() }
    }
    // Attached a tick late: the press that opened this menu is still travelling.
    const id = setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    return () => {
      clearTimeout(id)
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  return (
    <div
      ref={panel}
      className="context-menu"
      role="menu"
      aria-label={label}
      style={{ left: pos.x, top: pos.y }}
      // The menu is not the card: nothing here may start a drag or reach the
      // editor underneath.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((item, index) => (
        <button
          key={index}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          className={`context-menu__item${item.danger ? ' context-menu__item--danger' : ''}`}
          onClick={() => { item.onSelect(); onClose() }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
