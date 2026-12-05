import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, durationFromDelta, freeResize, heightFor, isOddSlot, slotStarts, startFromOffset, topFor } from './geometry'
import type { Min } from '@/domain/types'

const bounds = { start: 480 as Min, end: 600 as Min } // 08:00–10:00, four slots

describe('slotStarts', () => {
  it('lists every 30-minute start within the bounds', () => {
    expect(slotStarts(bounds)).toEqual([480, 510, 540, 570])
  })

  it('returns nothing for inverted bounds', () => {
    expect(slotStarts({ start: 600 as Min, end: 480 as Min })).toEqual([])
  })
})

describe('isOddSlot', () => {
  it('alternates every 30 minutes', () => {
    expect(isOddSlot(480)).toBe(false) // 08:00
    expect(isOddSlot(510)).toBe(true)  // 08:30
    expect(isOddSlot(540)).toBe(false) // 09:00
  })

  it('bands from midnight, not from the start of the day', () => {
    // The gutter and the columns both call this with absolute minutes, so the
    // phase must not depend on where a routine's day happens to begin.
    expect(isOddSlot(0)).toBe(false)
    expect(isOddSlot(30)).toBe(true)
    expect(isOddSlot(1410)).toBe(true) // 23:30
  })
})

describe('topFor / heightFor', () => {
  it('places the first slot at zero', () => {
    expect(topFor(bounds, 480 as Min)).toBe(0)
  })

  it('advances one row height per slot', () => {
    expect(topFor(bounds, 540 as Min)).toBe(ROW_HEIGHT * 2)
  })

  it('sizes a block by its duration', () => {
    expect(heightFor(90)).toBe(ROW_HEIGHT * 3)
  })
})

describe('startFromOffset', () => {
  it('snaps a pixel offset to the containing slot', () => {
    expect(startFromOffset(bounds, 0)).toBe(480)
    expect(startFromOffset(bounds, ROW_HEIGHT - 1)).toBe(480)
    expect(startFromOffset(bounds, ROW_HEIGHT)).toBe(510)
  })

  it('clamps above the top of the day', () => {
    expect(startFromOffset(bounds, -50)).toBe(480)
  })

  it('clamps to the last slot at the bottom of the day', () => {
    expect(startFromOffset(bounds, ROW_HEIGHT * 99)).toBe(570)
  })
})

describe('durationFromDelta', () => {
  it('leaves the duration unchanged for a tiny drag', () => {
    expect(durationFromDelta(60, 3)).toBe(60)
  })

  it('grows by one slot per row height dragged down', () => {
    expect(durationFromDelta(60, ROW_HEIGHT)).toBe(90)
    expect(durationFromDelta(60, ROW_HEIGHT * 2)).toBe(120)
  })

  it('shrinks when dragged up', () => {
    expect(durationFromDelta(90, -ROW_HEIGHT)).toBe(60)
  })

  it('never shrinks below one slot', () => {
    expect(durationFromDelta(60, -ROW_HEIGHT * 10)).toBe(30)
  })
})

describe('freeResize', () => {
  const day = { start: 480 as Min, end: 1440 as Min }

  it('follows the pointer and snaps only the preview', () => {
    expect(freeResize('bottom', { startMin: 540, durationMin: 60 }, 20, day))
      .toEqual({ top: 64, height: 84, preview: { startMin: 540, durationMin: 90 } })
  })

  it('never goes below one slot', () => {
    expect(freeResize('bottom', { startMin: 540, durationMin: 60 }, -100, day))
      .toEqual({ top: 64, height: 32, preview: { startMin: 540, durationMin: 30 } })
  })

  it('moves the top edge and holds the end', () => {
    expect(freeResize('top', { startMin: 540, durationMin: 60 }, -20, day))
      .toEqual({ top: 44, height: 84, preview: { startMin: 510, durationMin: 90 } })
  })

  it('stops the top edge at the grid start', () => {
    expect(freeResize('top', { startMin: 540, durationMin: 60 }, -200, day))
      .toEqual({ top: 0, height: 128, preview: { startMin: 480, durationMin: 120 } })
  })

  it('stops the bottom edge at the grid end', () => {
    expect(freeResize('bottom', { startMin: 1380, durationMin: 60 }, 500, day).height).toBe(64)
  })
})
