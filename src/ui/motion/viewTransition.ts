import { flushSync } from 'react-dom'
import { canMorph } from './gate'
import { CLOSE, EASE, MS, OPEN } from './spring'
import './motion.css'

export type MorphType = 'open' | 'close' | 'look' | 'swap'

export type MorphOptions = {
  /** The block's time line and the panel's meta line travel as a pair. */
  meta?: boolean
  /** Once both snapshots exist: the pseudo-elements can be animated. */
  onReady?: () => void
  /** When it is over, skipped, or never ran. */
  onFinish?: () => void
}

const DURATION: Record<MorphType, number> = { open: OPEN.ms, close: CLOSE.ms, look: MS.look, swap: MS.swap }
const EASING: Record<MorphType, string> = { open: OPEN.curve, close: CLOSE.curve, look: EASE, swap: EASE }

let running: ViewTransition | null = null
// Each morph takes a number; only the latest may clear the page's marks, so an
// older transition finishing late never strips the marks of the one after it.
let latest = 0

/**
 * Runs a panel update as a View Transition. The page is marked first
 * (`data-vt`, and the duration and easing the CSS reads), so the old snapshot
 * is already taken with names on and outlines off. A transition cannot reverse,
 * so a new one finishes the running one at once and starts from there.
 */
export function morph(type: MorphType, update: () => void, options: MorphOptions = {}): void {
  const { meta = false, onReady, onFinish } = options
  if (!canMorph()) {
    update()
    onFinish?.()
    return
  }
  running?.skipTransition()

  const html = document.documentElement
  const mine = ++latest
  html.dataset.vt = type
  if (meta) html.dataset.vtMeta = ''
  else delete html.dataset.vtMeta
  html.style.setProperty('--d-vt', `${DURATION[type]}ms`)
  html.style.setProperty('--vt-ease', EASING[type])

  const clear = () => {
    if (mine !== latest) return
    running = null
    delete html.dataset.vt
    delete html.dataset.vtMeta
    html.style.removeProperty('--d-vt')
    html.style.removeProperty('--vt-ease')
  }

  let transition: ViewTransition
  try {
    transition = document.startViewTransition(() => flushSync(update))
  } catch {
    clear()
    update()
    onFinish?.()
    return
  }
  running = transition
  // A skipped transition rejects both promises; that is not an error here.
  transition.ready.then(() => onReady?.(), () => {})
  const done = () => { clear(); onFinish?.() }
  transition.finished.then(done, done)
}
