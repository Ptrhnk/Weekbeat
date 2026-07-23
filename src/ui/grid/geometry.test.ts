import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, heightFor, slotStarts, startFromOffset, topFor } from './geometry'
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
