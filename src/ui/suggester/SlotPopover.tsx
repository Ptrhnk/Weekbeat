import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useUi } from '@/app/store'
import { durationThatFits } from '@/domain/collision'
import { format } from '@/domain/time'
import { WEEKDAY_LABELS, type Template } from '@/domain/types'
import { ActivitySuggester, type ActivitySuggesterProps } from './ActivitySuggester'

export type Rect = { left: number; top: number; right: number; bottom: number }

/** Breathing room from the anchor, and from the edges of the window. */
const GAP = 8

/** Matches `.slot-popover` in suggester.css; the fallback before it is measured. */
const DEFAULT_SIZE = { width: 260, height: 340 }

/**
 * Where the card goes: beside the slot, level with its top. It flips to the
 * other side rather than hanging off the right edge, and rides up rather than
 * off the bottom — the point is to keep both the card and the week in view.
 */
export function popoverPosition(
  anchor: Rect,
  viewport: { width: number; height: number },
  size: { width: number; height: number },
): { left: number; top: number } {
  const right = anchor.right + GAP
  const left = right + size.width > viewport.width - GAP
    ? anchor.left - GAP - size.width
    : right
  const top = anchor.top + size.height > viewport.height - GAP
    ? viewport.height - GAP - size.height
    : anchor.top
  return {
    left: Math.max(GAP, left),
    top: Math.max(GAP, top),
  }
}

export type SlotPopoverProps = Omit<ActivitySuggesterProps, 'className' | 'onHighlightChange'>

/** The desktop shell: the suggester, anchored at the slot that was clicked. */
export function SlotPopover(props: SlotPopoverProps) {
  const { routine, weekday, startMin, onClose } = props
  const setPendingPlacement = useUi((s) => s.setPendingPlacement)

  // The row the keyboard is on is drawn on the grid at the length it would
  // take, so arrowing down the list previews each block before anything is
  // written. Cleared on the way out, whichever way the popover leaves.
  const sketch = useCallback((template: Template | null) => {
    setPendingPlacement(template === null ? null : {
      weekday,
      startMin,
      durationMin: durationThatFits(routine, weekday, startMin, template.defaultDurationMin),
    })
  }, [routine, weekday, startMin, setPendingPlacement])

  useEffect(() => () => setPendingPlacement(null), [setPendingPlacement])
  const cardRef = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  // The slot's own box is the anchor, not the pointer: the card should read as
  // belonging to the cell it will fill, wherever inside it the click landed.
  useLayoutEffect(() => {
    function place() {
      const slot = document.querySelector(
        `[data-testid="day-column-${weekday}"] .day-column__slot[data-slot-start="${startMin}"]`,
      )
      if (!slot) return
      const card = cardRef.current?.getBoundingClientRect()
      const size = card && card.width > 0 ? { width: card.width, height: card.height } : DEFAULT_SIZE
      setAt(popoverPosition(
        slot.getBoundingClientRect(),
        { width: window.innerWidth, height: window.innerHeight },
        size,
      ))
    }
    place()
    // The grid scrolls inside its own box, so follow scrolls anywhere (capture).
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [weekday, startMin])

  // Click-away closes. Attached a tick late so the click that opened the
  // popover does not immediately close it again.
  useEffect(() => {
    function onDown(event: PointerEvent) {
      if (cardRef.current?.contains(event.target as Node)) return
      onClose()
    }
    const id = setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', onDown) }
  }, [onClose])

  return (
    <div
      ref={cardRef}
      className="slot-popover"
      // The layout effect runs before paint, so the anchored position is the
      // first one drawn. The corner is only ever seen if the slot element has
      // gone — better a card in the corner than a card nobody can see.
      style={at ?? { left: GAP, top: GAP }}
    >
      <p className="slot-popover__slot">{WEEKDAY_LABELS[weekday]} {format(startMin)}</p>
      <ActivitySuggester {...props} onHighlightChange={sketch} />
    </div>
  )
}
