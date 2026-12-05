import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, motionHarness } from './motionHarness'
import { CLOSE, EASE, OPEN } from './spring'
import { morph } from './viewTransition'

const html = document.documentElement
let harness: ReturnType<typeof motionHarness> | null = null
const motion = () => (harness = motionHarness())

afterEach(async () => {
  // Settle anything a test left running so its marks do not leak into the next.
  harness?.transitions.forEach((t) => t.finish())
  await flushPromises()
  harness?.restore()
  harness = null
})

describe('morph', () => {
  it('applies at once and marks nothing when it cannot morph', () => {
    const update = vi.fn()
    const onFinish = vi.fn()
    morph('open', update, { onFinish })
    expect(update).toHaveBeenCalledOnce()
    expect(onFinish).toHaveBeenCalledOnce()
    expect(html.dataset.vt).toBeUndefined()
  })

  it('marks the page before the old snapshot and updates inside the transition', () => {
    const m = motion()
    const update = vi.fn()
    morph('open', update, { meta: true })
    expect(html.dataset.vt).toBe('open')
    expect(html.dataset.vtMeta).toBe('')
    expect(html.style.getPropertyValue('--d-vt')).toBe('475ms')
    expect(html.style.getPropertyValue('--vt-ease')).toBe(OPEN.curve)
    expect(update).not.toHaveBeenCalled()
    m.transitions[0]!.run()
    expect(update).toHaveBeenCalledOnce()
  })

  it('times close, look and swap', () => {
    motion()
    morph('close', () => {})
    expect(html.style.getPropertyValue('--d-vt')).toBe('401ms')
    expect(html.style.getPropertyValue('--vt-ease')).toBe(CLOSE.curve)
    morph('look', () => {})
    expect(html.style.getPropertyValue('--d-vt')).toBe('280ms')
    expect(html.style.getPropertyValue('--vt-ease')).toBe(EASE)
    morph('swap', () => {})
    expect(html.style.getPropertyValue('--d-vt')).toBe('180ms')
    expect(html.style.getPropertyValue('--vt-ease')).toBe(EASE)
  })

  it('clears the marks and calls onReady and onFinish', async () => {
    const m = motion()
    const onReady = vi.fn()
    const onFinish = vi.fn()
    morph('open', () => {}, { meta: true, onReady, onFinish })
    m.transitions[0]!.run()
    await flushPromises()
    expect(onReady).toHaveBeenCalledOnce()
    expect(onFinish).not.toHaveBeenCalled()
    m.transitions[0]!.finish()
    await flushPromises()
    expect(onFinish).toHaveBeenCalledOnce()
    expect(html.dataset.vt).toBeUndefined()
    expect(html.dataset.vtMeta).toBeUndefined()
  })

  it('skips a running transition before starting the next', () => {
    const m = motion()
    const first = vi.fn()
    const second = vi.fn()
    morph('open', first)
    morph('close', second)
    expect(m.transitions[0]!.skipped).toBe(true)
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
    expect(html.dataset.vt).toBe('close')
  })

  it('a finished older transition leaves the newer one marked', async () => {
    const m = motion()
    morph('open', () => {})
    morph('close', () => {})
    m.transitions[0]!.finish()
    await flushPromises()
    expect(html.dataset.vt).toBe('close')
  })

  it('applies directly when startViewTransition throws', () => {
    motion()
    document.startViewTransition = (() => { throw new Error('busy') }) as unknown as typeof document.startViewTransition
    const update = vi.fn()
    morph('look', update)
    expect(update).toHaveBeenCalledOnce()
    expect(html.dataset.vt).toBeUndefined()
  })
})
