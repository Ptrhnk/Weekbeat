import { flushSync } from 'react-dom'
import type { Editing, EditingTransition } from '@/app/store'
import { canMorph } from './gate'
import { CLOSE, OPEN } from './spring'
import { morph } from './viewTransition'

/**
 * A session's panel grows out of its block and shrinks back into it; an
 * activity's settings do the same with its card in the list. The block lends
 * the panel's names (motion.css, `[data-vt-src]`) for one snapshot only, so a
 * name is never on two elements at once: on open it gives them up in the
 * update, on close it takes them in the update and returns them at the end.
 */

type PanelEditing = Extract<Editing, { kind: 'instance' } | { kind: 'template' }>

const isPanel = (e: Editing): e is PanelEditing => e.kind === 'instance' || e.kind === 'template'
const panelKey = (e: PanelEditing) => (e.kind === 'instance' ? `instance:${e.instanceId}` : `template:${e.templateId}`)

/** The block's time line, or the card's length, that pairs with the panel's meta line. */
const META = '.instance-block__time, .template-card__duration'

export function transitionKind(from: Editing, to: Editing): 'open' | 'close' | 'swap' | null {
  if (from.kind === 'none' && isPanel(to)) return 'open'
  if (isPanel(from) && to.kind === 'none') return 'close'
  if (isPanel(from) && isPanel(to)) return panelKey(from) === panelKey(to) ? null : 'swap'
  // The other dialogs do not animate.
  return null
}

type Edges = { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Edges, b: Edges) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

/**
 * Whether the block or card can be seen. A panel flying in from somewhere off
 * screen reads as a glitch, so without a visible source it fades in place.
 */
export function onScreen(el: Element): boolean {
  if (!el.isConnected || el.closest('[inert]')) return false
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  if (!overlaps(rect, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight })) return false
  const clip = el.closest('.week-scroll, .palette-wrap')
  return !clip || overlaps(rect, clip.getBoundingClientRect())
}

export function sourceOf(editing: Editing): HTMLElement | null {
  const el = editing.kind === 'instance'
    ? document.querySelector<HTMLElement>(`[data-instance-id="${editing.instanceId}"]`)
    : editing.kind === 'template'
      ? document.querySelector<HTMLElement>(`[data-testid="template-card-${editing.templateId}"]`)
      : null
  return el && onScreen(el) ? el : null
}

/**
 * A data attribute rather than a class: React rewrites a block's `className`
 * whenever its classes change, which would take a lent name back mid-transition.
 */
export function lend(el: HTMLElement | null, on: boolean): void {
  if (!el) return
  if (on) el.setAttribute('data-vt-src', '')
  else el.removeAttribute('data-vt-src')
}

let fadeNext = false

/** The next close fades the panel where it is: its session is being deleted. */
export function fadeNextClose(): void {
  fadeNext = true
}

type Outline = Pick<CSSStyleDeclaration, 'outlineStyle' | 'outlineWidth' | 'outlineOffset' | 'outlineColor'>

function outlineOf(el: Element): Outline | null {
  const cs = getComputedStyle(el)
  if (!cs.outlineStyle || cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0) return null
  return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineOffset: cs.outlineOffset, outlineColor: cs.outlineColor }
}

const NO_SHADOW = '0px 0px 0px 0px rgba(0, 0, 0, 0)'
const PANEL_SHADOW = '0px 12px 32px 0px rgba(0, 0, 0, 0.45)'

type PanelLook = { radius: string; shadow: string }
function lookOf(panel: Element): PanelLook {
  const cs = getComputedStyle(panel)
  return { radius: cs.borderTopLeftRadius, shadow: cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow : PANEL_SHADOW }
}

/**
 * The travelling box goes from the block's corners, no shadow and no fill to
 * the panel's, or back. Without this the corners and the shadow jumped at both
 * ends. The box also carries the outline the block has at the far end, because
 * no snapshot contains one.
 */
function frame(kind: 'open' | 'close', srcRadius: string, panel: PanelLook, outline: Outline | null): Animation[] {
  const opening = kind === 'open'
  const spring = opening ? OPEN : CLOSE
  const html = document.documentElement
  const opts: KeyframeAnimationOptions = {
    duration: spring.ms, easing: spring.curve, fill: 'both', pseudoElement: '::view-transition-group(panel)',
  }
  const surface = getComputedStyle(html).getPropertyValue('--surface').trim() || 'transparent'
  const started: Animation[] = []
  try {
    started.push(html.animate(opening
      ? [{ borderRadius: srcRadius, boxShadow: NO_SHADOW }, { borderRadius: panel.radius, boxShadow: panel.shadow }]
      : [{ borderRadius: panel.radius, boxShadow: panel.shadow }, { borderRadius: srcRadius, boxShadow: NO_SHADOW }], opts))
    started.push(html.animate(opening
      ? [{ backgroundColor: 'transparent' }, { backgroundColor: surface, offset: 0.3 }, { backgroundColor: surface }]
      : [{ backgroundColor: surface }, { backgroundColor: surface, offset: 0.7 }, { backgroundColor: 'transparent' }], opts))
    if (outline) {
      // Opening: gone early, as the block turns into the panel. Closing: in
      // early and held, so it rides the box all the way into the block.
      const clear = { ...outline, outlineColor: 'transparent' }
      started.push(html.animate((opening
        ? [outline, { ...clear, offset: 0.3 }, clear]
        : [clear, { ...outline, offset: 0.3 }, outline]) as Keyframe[], opts))
    }
  } catch {
    // The transition was skipped before its pseudo-elements existed.
  }
  return started
}

/** `fill: 'both'` keeps an animation alive after it ends; these die with their transition. */
const cancelAll = (animations: Animation[]) => animations.forEach((a) => a.cancel())

export const panelTransition: EditingTransition = (from, to, apply) => {
  const inPlace = fadeNext
  fadeNext = false
  const kind = transitionKind(from, to)
  if (!kind || !canMorph()) {
    apply()
    return
  }

  if (kind === 'swap') {
    morph('swap', apply)
    return
  }

  if (kind === 'open') {
    const src = sourceOf(to)
    if (!src) {
      morph('open', apply)
      return
    }
    // Read before lending: a lending block's outline is switched off.
    const radius = getComputedStyle(src).borderTopLeftRadius
    const outline = outlineOf(src)
    const meta = !!src.querySelector(META)
    let box: Animation[] = []
    lend(src, true)
    morph('open', () => { lend(src, false); apply() }, {
      meta,
      onReady: () => {
        const panel = document.querySelector('.vt-panel')
        if (panel) box = frame('open', radius, lookOf(panel), outline)
      },
      onFinish: () => { lend(src, false); cancelAll(box) },
    })
    return
  }

  const panel = document.querySelector('.vt-panel')
  const src = inPlace ? null : sourceOf(from)
  if (!src || !panel) {
    morph('close', apply)
    return
  }
  const look = lookOf(panel)
  const radius = getComputedStyle(src).borderTopLeftRadius
  // The edit look has no meta line of the session's to hand the time to.
  const meta = !!src.querySelector(META) && !!panel.querySelector('.vt-meta')
  let outline: Outline | null = null
  let box: Animation[] = []
  morph('close', () => {
    // Commit first, so the outline read is the block's own end state (none,
    // or the selection's), then lend the names for the new snapshot.
    flushSync(apply)
    outline = outlineOf(src)
    lend(src, true)
  }, {
    meta,
    onReady: () => { box = frame('close', radius, look, outline) },
    onFinish: () => { lend(src, false); cancelAll(box) },
  })
}

/** Larger view, smaller view, edit activity and back: the panel reshapes in place. */
export function morphLook(update: () => void): void {
  morph('look', update)
}
