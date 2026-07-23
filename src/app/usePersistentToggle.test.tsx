import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePersistentToggle } from './usePersistentToggle'

beforeEach(() => localStorage.clear())

describe('usePersistentToggle', () => {
  it('uses the fallback when nothing is stored, then persists writes', () => {
    const { result } = renderHook(() => usePersistentToggle('lines', true))
    expect(result.current[0]).toBe(true)

    act(() => result.current[1](false))
    expect(result.current[0]).toBe(false)
    expect(localStorage.getItem('lines')).toBe('false')
  })

  it('reads an existing stored value over the fallback', () => {
    localStorage.setItem('lines', 'false')
    const { result } = renderHook(() => usePersistentToggle('lines', true))
    expect(result.current[0]).toBe(false)
  })
})
