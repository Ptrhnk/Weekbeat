import { PHONE_QUERY, REDUCED_MOTION_QUERY } from '@/app/useMediaQuery'

// Read at call time rather than through a hook: the callers are event
// handlers and effects, and the setting can change while the app is open.
const matches = (query: string) => typeof window.matchMedia === 'function' && window.matchMedia(query).matches

/**
 * Whether the board may animate. Reduce motion and the phone layout keep the
 * app exactly as it was before motion, and so does a browser (or jsdom) that
 * cannot run the Web Animations API.
 */
export function canAnimate(): boolean {
  if (matches(REDUCED_MOTION_QUERY) || matches(PHONE_QUERY)) return false
  return typeof Element.prototype.animate === 'function'
}

/** Whether panels may morph: everything above, plus View Transitions. */
export function canMorph(): boolean {
  return canAnimate() && typeof document.startViewTransition === 'function'
}
