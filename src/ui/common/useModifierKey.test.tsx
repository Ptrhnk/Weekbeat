import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { hasModifier, useModifierKey } from './useModifierKey'

function key(type: 'keydown' | 'keyup', init: KeyboardEventInit) {
  act(() => { window.dispatchEvent(new KeyboardEvent(type, init)) })
}

describe('hasModifier', () => {
  it('accepts either Cmd or Ctrl, so the same handler serves both platforms', () => {
    expect(hasModifier({ metaKey: true, ctrlKey: false })).toBe(true)
    expect(hasModifier({ metaKey: false, ctrlKey: true })).toBe(true)
    expect(hasModifier({ metaKey: false, ctrlKey: false })).toBe(false)
  })
})

describe('useModifierKey', () => {
  it('starts released', () => {
    expect(renderHook(() => useModifierKey()).result.current).toBe(false)
  })

  it('follows the key down and up', () => {
    const { result } = renderHook(() => useModifierKey())

    key('keydown', { key: 'Meta', metaKey: true })
    expect(result.current).toBe(true)

    key('keyup', { key: 'Meta', metaKey: false })
    expect(result.current).toBe(false)
  })

  it('releases when the window loses focus', () => {
    // Holding ⌘ while tabbing away sends the keyup to another window; without
    // this reset the grid would come back still armed.
    const { result } = renderHook(() => useModifierKey())
    key('keydown', { key: 'Control', ctrlKey: true })
    expect(result.current).toBe(true)

    act(() => { window.dispatchEvent(new Event('blur')) })
    expect(result.current).toBe(false)
  })

  it('releases when the tab is hidden', () => {
    const { result } = renderHook(() => useModifierKey())
    key('keydown', { key: 'Meta', metaKey: true })

    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(result.current).toBe(false)
  })

  it('stops listening once unmounted', () => {
    const { result, unmount } = renderHook(() => useModifierKey())
    unmount()
    key('keydown', { key: 'Meta', metaKey: true })
    expect(result.current).toBe(false)
  })
})
