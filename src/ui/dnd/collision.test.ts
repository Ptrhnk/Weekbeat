import { describe, expect, it } from 'vitest'
import { nearestByTop } from './collision'

const COL = 100
const rect = (top: number, left: number) => ({
  top, left, right: left + COL, bottom: top + 32, width: COL, height: 32,
})

describe('nearestByTop', () => {
  it('picks the droppable whose top is closest to the dragged top, in the same column', () => {
    const droppables = [
      { id: 'a', rect: rect(0, 0) },
      { id: 'b', rect: rect(32, 0) },
      { id: 'c', rect: rect(64, 0) },
      { id: 'd', rect: rect(32, 200) }, // other column
    ]
    // Block spans 10..110, centre 60 → column 0; nearest top is 'b'.
    expect(nearestByTop(droppables, { top: 34, left: 10, right: 110 })).toBe('b')
  })

  describe('horizontal choice follows the block centre, not mere overlap', () => {
    const left = { id: 'left', rect: rect(0, 0) }
    const right = { id: 'right', rect: rect(0, 100) }
    const droppables = [left, right]

    it('stays in the left column while the centre is still over it', () => {
      // Block spans 40..140: it overlaps both columns, but its centre (90) is
      // still in the left one.
      expect(nearestByTop(droppables, { top: 0, left: 40, right: 140 })).toBe('left')
    })

    it('switches as soon as the centre crosses the boundary', () => {
      // Centre 110 — barely past the seam, and already the right column.
      expect(nearestByTop(droppables, { top: 0, left: 60, right: 160 })).toBe('right')
    })

    it('does not need the block to clear a whole column to switch', () => {
      // The old overlap rule kept this on the left until left >= 100.
      expect(nearestByTop(droppables, { top: 0, left: 51, right: 151 })).toBe('right')
    })
  })

  it('falls back to the nearest column when the centre is outside them all', () => {
    // Dragged off the right-hand edge of the grid: still lands in the last column
    // rather than nowhere.
    const droppables = [
      { id: 'a', rect: rect(0, 0) },
      { id: 'b', rect: rect(0, 100) },
    ]
    expect(nearestByTop(droppables, { top: 0, left: 400, right: 500 })).toBe('b')
  })

  it('returns null only when there is nothing to land on', () => {
    expect(nearestByTop([], { top: 0, left: 0, right: 100 })).toBeNull()
  })
})
