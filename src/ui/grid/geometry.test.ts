import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, durationFromDelta, heightFor, isOddSlot, slotStarts, startFromOffset, topFor } from './geometry'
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
