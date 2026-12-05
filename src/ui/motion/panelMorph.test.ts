import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setEditingTransition, useUi, type Editing } from '@/app/store'
import { flushPromises, motionHarness } from './motionHarness'
import { fadeNextClose, onScreen, panelTransition, transitionKind } from './panelMorph'

type Box = { left: number; top: number; width: number; height: number }

function place(el: Element, box: Box) {
  el.getBoundingClientRect = () => ({
    ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => box,
  }) as DOMRect
}

let harness: ReturnType<typeof motionHarness>
let block: HTMLElement

/** A week with one block in view, shaped like the app's markup. */
function week() {
  document.body.innerHTML = `
    <div class="week-scroll">
      <div class="instance-block" data-instance-id="a">
        <span class="instance-block__icon"><svg></svg></span>
        <span class="instance-block__name">Workout</span>
        <div class="instance-block__time">7:00–8:00</div>
      </div>
    </div>`
  place(document.querySelector('.week-scroll')!, { left: 0, top: 0, width: 1000, height: 700 })
  block = document.querySelector<HTMLElement>('[data-instance-id="a"]')!
  place(block, { left: 100, top: 100, width: 120, height: 64 })
}

/** What App renders for an open session panel. */
function mountPanel() {
  const panel = document.createElement('div')
  panel.className = 'popover vt-panel'
  panel.innerHTML = '<p class="popover__meta vt-meta">Po 7:00–8:00</p>'
  document.body.append(panel)
}
const unmountPanel = () => document.querySelector('.vt-panel')?.remove()

const html = document.documentElement
const session: Editing = { kind: 'instance', instanceId: 'a' }
const none: Editing = { kind: 'none' }

beforeEach(() => {
  harness = motionHarness()
  week()
})

afterEach(async () => {
  harness.transitions.forEach((t) => t.finish())
  await flushPromises()
  harness.restore()
  setEditingTransition(null)
  document.body.innerHTML = ''
})

describe('transitionKind', () => {
  it.each<[Editing, Editing, ReturnType<typeof transitionKind>]>([
    [none, session, 'open'],
    [none, { kind: 'template', templateId: 't' }, 'open'],
    [session, none, 'close'],
    [{ kind: 'template', templateId: 't' }, none, 'close'],
    [session, { kind: 'instance', instanceId: 'b' }, 'swap'],
    [session, { kind: 'template', templateId: 't' }, 'swap'],
    [{ kind: 'template', templateId: 't' }, { kind: 'template', templateId: 'u' }, 'swap'],
    [session, session, null],
    [none, { kind: 'batch' }, null],
    [{ kind: 'batch' }, session, null],
    [session, { kind: 'about' }, null],
  ])('%o to %o is %s', (from, to, kind) => {
    expect(transitionKind(from, to)).toBe(kind)
  })
})

describe('onScreen', () => {
  it('is true for a block in view', () => {
    expect(onScreen(block)).toBe(true)
  })

  it('is false above the viewport', () => {
    place(block, { left: 100, top: -200, width: 120, height: 64 })
    expect(onScreen(block)).toBe(false)
  })

  it('is false inside an inert ancestor', () => {
    block.parentElement!.setAttribute('inert', '')
    expect(onScreen(block)).toBe(false)
  })

  it('is false at zero size', () => {
    place(block, { left: 100, top: 100, width: 0, height: 0 })
    expect(onScreen(block)).toBe(false)
  })

  it('is false when scrolled out of the week', () => {
    place(document.querySelector('.week-scroll')!, { left: 0, top: 0, width: 1000, height: 80 })
    expect(onScreen(block)).toBe(false)
  })
})

describe('panelTransition', () => {
  it('open lends the block before the snapshot and takes it back in the update', () => {
    const apply = vi.fn(mountPanel)
    panelTransition(none, session, apply)
    expect(html.dataset.vt).toBe('open')
    expect(html.dataset.vtMeta).toBe('')
    expect(block.hasAttribute('data-vt-src')).toBe(true)
    harness.transitions[0]!.run()
    expect(apply).toHaveBeenCalledOnce()
    expect(block.hasAttribute('data-vt-src')).toBe(false)
  })

  it('open animates the travelling box once both pictures exist', async () => {
    panelTransition(none, session, mountPanel)
    harness.transitions[0]!.run()
    await flushPromises()
    const onBox = harness.animations.filter((a) => a.options.pseudoElement === '::view-transition-group(panel)')
    expect(onBox.length).toBeGreaterThan(0)
    expect(onBox[0]!.options.duration).toBe(475)
  })

  it("the box's animations end with their transition", async () => {
    panelTransition(none, session, mountPanel)
    harness.transitions[0]!.run()
    await flushPromises()
    const onBox = harness.animations.filter((a) => a.options.pseudoElement === '::view-transition-group(panel)')
    expect(onBox.every((a) => a.cancel.mock.calls.length === 0)).toBe(true)
    harness.transitions[0]!.finish()
    await flushPromises()
    expect(onBox.every((a) => a.cancel.mock.calls.length === 1)).toBe(true)
  })

  it('close lends the block in the update and takes it back when finished', async () => {
    mountPanel()
    const apply = vi.fn(unmountPanel)
    panelTransition(session, none, apply)
    expect(html.dataset.vt).toBe('close')
    expect(block.hasAttribute('data-vt-src')).toBe(false)
    harness.transitions[0]!.run()
    expect(apply).toHaveBeenCalledOnce()
    expect(block.hasAttribute('data-vt-src')).toBe(true)
    harness.transitions[0]!.finish()
    await flushPromises()
    expect(block.hasAttribute('data-vt-src')).toBe(false)
    expect(html.dataset.vt).toBeUndefined()
  })

  it('an off-screen block is not lent', () => {
    place(block, { left: 100, top: 2000, width: 120, height: 64 })
    const apply = vi.fn(mountPanel)
    panelTransition(none, session, apply)
    expect(block.hasAttribute('data-vt-src')).toBe(false)
    harness.transitions[0]!.run()
    expect(apply).toHaveBeenCalledOnce()
    expect(block.hasAttribute('data-vt-src')).toBe(false)
  })

  it('fadeNextClose closes without lending, once', () => {
    mountPanel()
    fadeNextClose()
    panelTransition(session, none, unmountPanel)
    harness.transitions[0]!.run()
    expect(block.hasAttribute('data-vt-src')).toBe(false)

    mountPanel()
    panelTransition(session, none, unmountPanel)
    harness.transitions[1]!.run()
    expect(block.hasAttribute('data-vt-src')).toBe(true)
  })

  it('swaps between two panels without lending', () => {
    mountPanel()
    panelTransition(session, { kind: 'instance', instanceId: 'b' }, () => {})
    expect(html.dataset.vt).toBe('swap')
    expect(block.hasAttribute('data-vt-src')).toBe(false)
  })

  it('a close during an open ends closed and clean', async () => {
    useUi.setState({ editing: none })
    setEditingTransition(panelTransition)
    useUi.getState().open(session)
    useUi.getState().close()
    expect(harness.transitions[0]!.skipped).toBe(true)
    harness.transitions.forEach((t) => t.finish())
    await flushPromises()
    expect(useUi.getState().editing).toEqual(none)
    expect(document.querySelector('[data-vt-src]')).toBeNull()
    expect(html.dataset.vt).toBeUndefined()
  })
})
