import { describe, expect, it } from 'vitest'
import { nearestByTop } from './collision'

const rect = (top: number, left: number) => ({
  top, left, right: left + 100, bottom: top + 28, width: 100, height: 28,
})

describe('nearestByTop', () => {
  it('picks the droppable whose top is closest to the dragged top, in the same column', () => {
    const droppables = [
      { id: 'a', rect: rect(0, 0) },
      { id: 'b', rect: rect(28, 0) },
      { id: 'c', rect: rect(56, 0) },
      { id: 'd', rect: rect(28, 200) }, // other column — ignored
    ]
    // dragged block top ≈ 30, left ≈ 10 → column 0, nearest top is 'b' (28)
    expect(nearestByTop(droppables, { top: 30, left: 10, right: 110 })).toBe('b')
  })

  it('returns null when nothing overlaps the column', () => {
    expect(nearestByTop([{ id: 'a', rect: rect(0, 0) }], { top: 0, left: 500, right: 600 })).toBeNull()
  })
})
