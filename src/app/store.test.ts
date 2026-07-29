import { beforeEach, describe, expect, it } from 'vitest'
import { useUi } from './store'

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
  it('settles the shift instead of dropping it', () => {
    const shift = { ids: ['a'], dWeekday: 1, dStart: 30 }
    useUi.getState().setDragShift(shift)
    useUi.getState().settleDragShift()

    // Still on screen, and marked as waiting: clearing it the moment the write
    // resolved put the block back at its old position for the frame or two
    // before the live query delivered the new one.
    expect(useUi.getState().dragShift).toEqual({ ...shift, settling: true })
  })

  it('has nothing to settle when no drag is in flight', () => {
    useUi.getState().setDragShift(null)
    useUi.getState().settleDragShift()
    expect(useUi.getState().dragShift).toBeNull()
  })
})
