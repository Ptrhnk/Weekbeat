import { vi, type Mock } from 'vitest'

/**
 * Test-only: jsdom has neither View Transitions nor the Web Animations API, so
 * the motion code takes its instant path there. This stands both in, so a
 * test can watch the motion path step by step.
 */

export type FakeTransition = {
  /** Runs the update callback, as the browser does once the old snapshot is taken. */
  run(): void
  /** Runs the update if it has not run yet, then settles `finished`. */
  finish(): void
  skipped: boolean
}

export type FakeAnimation = {
  id: string
  keyframes: Keyframe[]
  options: KeyframeAnimationOptions
  target: Element
  playState: 'running' | 'finished' | 'idle'
  finished: Promise<FakeAnimation>
  onfinish: (() => void) | null
  oncancel: (() => void) | null
  cancel: Mock
  /** Ends it as the browser would when its time runs out. */
  end(): void
}

export function motionHarness() {
  const saved = {
    startViewTransition: document.startViewTransition,
    animate: Element.prototype.animate,
    getAnimations: Element.prototype.getAnimations,
  }
  const transitions: FakeTransition[] = []
  const animations: FakeAnimation[] = []

  document.startViewTransition = ((callback?: (() => void) | { update?: () => void }) => {
    let ran = false
    let settle!: () => void
    let ready!: () => void
    const finished = new Promise<void>((resolve) => { settle = resolve })
    const readyPromise = new Promise<void>((resolve) => { ready = resolve })
    const run = () => {
      if (ran) return
      ran = true
      const update = typeof callback === 'function' ? callback : callback?.update
      update?.()
      ready()
    }
    const fake: FakeTransition = { run, finish: () => { run(); settle() }, skipped: false }
    transitions.push(fake)
    return {
      ready: readyPromise,
      finished,
      updateCallbackDone: readyPromise,
      skipTransition: () => { fake.skipped = true; run(); settle() },
      types: new Set<string>(),
    }
  }) as unknown as typeof document.startViewTransition

  const animate = vi.fn(function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions = {}) {
    let resolve!: (a: FakeAnimation) => void
    const anim: FakeAnimation = {
      id: options.id ?? '',
      keyframes,
      options,
      target: this,
      playState: 'running',
      finished: new Promise((r) => { resolve = r }),
      onfinish: null,
      oncancel: null,
      cancel: vi.fn(() => { anim.playState = 'idle'; anim.oncancel?.() }),
      end: () => { anim.playState = 'finished'; anim.onfinish?.(); resolve(anim) },
    }
    animations.push(anim)
    return anim as unknown as Animation
  })
  Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
  Element.prototype.getAnimations = function (this: Element) {
    return animations.filter((a) => a.target === this && a.playState === 'running') as unknown as Animation[]
  }

  return {
    transitions,
    animations,
    animate,
    restore() {
      document.startViewTransition = saved.startViewTransition
      Element.prototype.animate = saved.animate
      Element.prototype.getAnimations = saved.getAnimations
    },
  }
}

/** Lets promise callbacks (a transition's `ready`, `finished`) run. */
export const flushPromises = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
