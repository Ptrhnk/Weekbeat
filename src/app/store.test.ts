import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setEditingTransition, useUi } from './store'

describe('panel transitions', () => {
  beforeEach(() => useUi.setState({ editing: { kind: 'none' } }))
  afterEach(() => setEditingTransition(null))

  it('open and close run through a registered transition', () => {
    const seen: [string, string][] = []
    setEditingTransition((from, to, apply) => { seen.push([from.kind, to.kind]); apply() })
    useUi.getState().open({ kind: 'instance', instanceId: 'a' })
    expect(useUi.getState().editing).toEqual({ kind: 'instance', instanceId: 'a' })
    useUi.getState().close()
    expect(seen).toEqual([['none', 'instance'], ['instance', 'none']])
    expect(useUi.getState().editing).toEqual({ kind: 'none' })
  })

  it('waits for the transition to apply the change', () => {
    let apply: (() => void) | null = null
    setEditingTransition((_from, _to, run) => { apply = run })
    useUi.getState().open({ kind: 'instance', instanceId: 'a' })
    expect(useUi.getState().editing).toEqual({ kind: 'none' })
    apply!()
    expect(useUi.getState().editing).toEqual({ kind: 'instance', instanceId: 'a' })
  })

  it('a block opened with an anchor keeps it once the open lands', () => {
    let apply: (() => void) | null = null
    setEditingTransition((_from, _to, run) => { apply = run })
    useUi.setState({ anchorId: null })
    useUi.getState().open({ kind: 'instance', instanceId: 'a' }, { anchor: 'a' })
    apply!()
    // Shift-click extends from here even after the panel closes.
    expect(useUi.getState().anchorId).toBe('a')
  })

  it('a change asked for while another still waits lands after it', () => {
    const waiting: (() => void)[] = []
    const seen: [string, string][] = []
    setEditingTransition((from, to, apply) => { seen.push([from.kind, to.kind]); waiting.push(apply) })
    useUi.getState().open({ kind: 'instance', instanceId: 'a' })
    useUi.getState().close()
    // The close sees the open it follows, not the state before it.
    expect(seen).toEqual([['none', 'instance'], ['instance', 'none']])
    // The transitions run their updates late, in order; the open's is spent.
    waiting.forEach((apply) => apply())
    expect(useUi.getState().editing).toEqual({ kind: 'none' })
  })

  it('without one, open applies at once', () => {
    useUi.getState().open({ kind: 'instance', instanceId: 'a' })
    expect(useUi.getState().editing).toEqual({ kind: 'instance', instanceId: 'a' })
  })
})

describe('selection', () => {
  beforeEach(() => useUi.setState({ selection: [], anchorId: null, editing: { kind: 'none' } }))

  it('sets and clears the selection and anchor', () => {
    useUi.getState().setSelection(['a', 'b'])
    useUi.getState().setAnchor('a')
    expect(useUi.getState().selection).toEqual(['a', 'b'])
    expect(useUi.getState().anchorId).toBe('a')

    useUi.getState().clearSelection()
    expect(useUi.getState().selection).toEqual([])
    expect(useUi.getState().anchorId).toBeNull()
  })

  it('opening an editor clears selection and anchor', () => {
    useUi.getState().setSelection(['a'])
    useUi.getState().setAnchor('a')
    useUi.getState().open({ kind: 'instance', instanceId: 'x' })
    expect(useUi.getState().selection).toEqual([])
    expect(useUi.getState().anchorId).toBeNull()
  })

  it('the batch panel keeps the selection it edits', () => {
    useUi.getState().setSelection(['a', 'b'])
    useUi.getState().open({ kind: 'batch' })
    expect(useUi.getState().selection).toEqual(['a', 'b'])
  })

  it('clearing the selection closes the batch panel', () => {
    useUi.getState().setSelection(['a', 'b'])
    useUi.getState().open({ kind: 'batch' })
    useUi.getState().clearSelection()
    expect(useUi.getState().selection).toEqual([])
    expect(useUi.getState().editing.kind).toBe('none')
  })
})

describe('a drop keeps drawing itself until the write lands', () => {
  it('keeps the shift drawn, holding the positions it is waiting for', () => {
    const shift = { ids: ['a'], dWeekday: 1, dStart: 30 }
    const targets = { a: { weekday: 2, startMin: 630 } }
    useUi.getState().setDragShift(shift)
    useUi.getState().settleDragShift(targets)

    // Still on screen: clearing it the moment the write resolved put the block
    // back at its old position for the frame or two before the live query
    // delivered the new one. The positions are what retires it, because the
    // query can emit either side of that promise.
    expect(useUi.getState().dragShift).toEqual({ ...shift, settling: targets })
  })

  it('has nothing to settle when no drag is in flight', () => {
    useUi.getState().setDragShift(null)
    useUi.getState().settleDragShift({ a: { weekday: 0, startMin: 540 } })
    expect(useUi.getState().dragShift).toBeNull()
  })
})
