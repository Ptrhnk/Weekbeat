import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './tooltip.css'

/** Hover long enough to mean it; a pointer passing over a row of icons stays quiet. */
const DELAY_MS = 350
/** Once one tooltip is up, moving to the next icon shows its tip at once. */
const WARM_MS = 600
const GAP = 8

type Tip = { text: string; anchor: DOMRect }

/**
 * One tooltip for the whole app: any element with `data-tip="…"` gets it on
 * hover or keyboard focus. Rendered into <body> with fixed positioning, so a
 * panel's `overflow: hidden` or transform cannot clip or offset it.
 *
 * The tip is visual only. The element keeps its own aria-label, which is what
 * screen readers and tests use.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const warmUntil = useRef(0)
  // Whether the last input was a key rather than a pointer. A click focuses the
  // button too, and the tip should not linger after a click.
  const keyboard = useRef(true)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const target = (e: Event) => (e.target as Element | null)?.closest?.('[data-tip]') as HTMLElement | null

    function show(el: HTMLElement) {
      const text = el.dataset.tip
      if (text) setTip({ text, anchor: el.getBoundingClientRect() })
    }
    function hide() {
      window.clearTimeout(timer.current)
      setTip((current) => {
        if (current) warmUntil.current = Date.now() + WARM_MS
        return null
      })
    }

    function onOver(e: PointerEvent) {
      if (e.pointerType === 'touch') return
      const el = target(e)
      if (!el) return
      window.clearTimeout(timer.current)
      if (Date.now() < warmUntil.current) show(el)
      else timer.current = window.setTimeout(() => show(el), DELAY_MS)
    }
    function onOut(e: PointerEvent) {
      const el = target(e)
      if (el && !el.contains(e.relatedTarget as Node | null)) hide()
    }
    function onFocusIn(e: FocusEvent) {
      const el = target(e)
      if (el && keyboard.current) show(el)
    }
    function onPress() { keyboard.current = false; hide() }
    function onKey() { keyboard.current = true; hide() }

    document.addEventListener('pointerover', onOver)
    document.addEventListener('pointerout', onOut)
    document.addEventListener('pointerdown', onPress, true)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', hide)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('blur', hide)
    return () => {
      window.clearTimeout(timer.current)
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('pointerout', onOut)
      document.removeEventListener('pointerdown', onPress, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  // Above the element, centred; below it when there is no room above; nudged
  // in from the screen edges.
  useLayoutEffect(() => {
    if (!tip || !box.current) { setPos(null); return }
    const { width, height } = box.current.getBoundingClientRect()
    const a = tip.anchor
    const below = a.top - GAP - height < 4
    const top = below ? a.bottom + GAP : a.top - GAP - height
    const left = Math.min(Math.max(a.left + a.width / 2 - width / 2, 4), window.innerWidth - width - 4)
    setPos({ left, top, below })
  }, [tip])

  if (!tip) return null
  return createPortal(
    <div
      ref={box}
      role="tooltip"
      className={`tooltip${pos?.below ? ' tooltip--below' : ''}`}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
    >
      {tip.text}
    </div>,
    document.body,
  )
}
