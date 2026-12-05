import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PHONE_QUERY, REDUCED_MOTION_QUERY } from '@/app/useMediaQuery'
import { canAnimate, canMorph } from './gate'

const original = {
  matchMedia: window.matchMedia,
  animate: Element.prototype.animate,
  startViewTransition: document.startViewTransition,
}

/** Answers each media query from the map; anything unlisted does not match. */
function media(matches: Record<string, boolean>) {
  window.matchMedia = ((query: string) => ({
    matches: !!matches[query], media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia
}

beforeEach(() => {
  media({})
  Element.prototype.animate = (() => ({})) as unknown as typeof Element.prototype.animate
  document.startViewTransition = (() => ({})) as unknown as typeof document.startViewTransition
})

afterEach(() => {
  window.matchMedia = original.matchMedia
  Element.prototype.animate = original.animate
  document.startViewTransition = original.startViewTransition
})

describe('the motion gate', () => {
  it('animates and morphs on a desktop', () => {
    expect(canAnimate()).toBe(true)
    expect(canMorph()).toBe(true)
  })

  it('stays still under reduced motion', () => {
    media({ [REDUCED_MOTION_QUERY]: true })
    expect(canAnimate()).toBe(false)
    expect(canMorph()).toBe(false)
  })

  it('stays still on the phone layout', () => {
    media({ [PHONE_QUERY]: true })
    expect(canAnimate()).toBe(false)
  })

  it('does not morph without View Transitions', () => {
    ;(document as { startViewTransition?: unknown }).startViewTransition = undefined
    expect(canAnimate()).toBe(true)
    expect(canMorph()).toBe(false)
  })

  it('stays still where elements cannot animate', () => {
    ;(Element.prototype as { animate?: unknown }).animate = undefined
    expect(canAnimate()).toBe(false)
  })
})
