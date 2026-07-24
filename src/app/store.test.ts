import { beforeEach, describe, expect, it } from 'vitest'
import { useUi } from './store'

describe('selection', () => {
  beforeEach(() => useUi.setState({ selection: [], editing: { kind: 'none' } }))

  it('toggles ids and clears', () => {
    useUi.getState().toggleSelect('a')
    useUi.getState().toggleSelect('b')
    expect(useUi.getState().selection).toEqual(['a', 'b'])
    useUi.getState().toggleSelect('a')
    expect(useUi.getState().selection).toEqual(['b'])
    useUi.getState().clearSelection()
    expect(useUi.getState().selection).toEqual([])
  })

  it('opening an editor clears selection', () => {
    useUi.getState().toggleSelect('a')
    useUi.getState().open({ kind: 'instance', instanceId: 'x' })
    expect(useUi.getState().selection).toEqual([])
  })
})
