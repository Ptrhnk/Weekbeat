import { useEffect, type RefObject } from 'react'

/** Whether `el` can still scroll in the wheel's direction. */
function canScroll(el: HTMLElement, deltaY: number): boolean {
  const { overflowY } = getComputedStyle(el)
  if (overflowY !== 'auto' && overflowY !== 'scroll') return false
  if (el.scrollHeight <= el.clientHeight + 1) return false
  return deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1
}

/**
 * Keeps the mouse wheel inside a floating panel. A box in the panel that can
 * still scroll that way gets the wheel; otherwise it is dropped. Without this,
 * the wheel passed through at the end of the panel's content, or over parts
 * that do not scroll, and moved the week behind the open panel.
 */
export function useContainWheel(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const panel: HTMLElement = node
    function onWheel(event: WheelEvent) {
      // A trackpad pinch arrives as a wheel with ctrlKey set (so does Ctrl+wheel).
      // Both mean zoom the page, never scroll, so they pass untouched.
      if (event.deltaY === 0 || event.ctrlKey) return
      for (let el = event.target as HTMLElement | null; el && el !== panel.parentElement; el = el.parentElement) {
        if (canScroll(el, event.deltaY)) return
        if (el === panel) break
      }
      event.preventDefault()
    }
    // Not passive: preventDefault is the whole point.
    panel.addEventListener('wheel', onWheel, { passive: false })
    return () => panel.removeEventListener('wheel', onWheel)
    // No dependency list: a panel can swap its root element between renders
    // (the activity editor's duration prompt), and the listener must follow.
  })
}
