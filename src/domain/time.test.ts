import { describe, expect, it } from 'vitest'
import { SLOT, add, format, parse, snap, MAX_DAY_END } from './time'
import type { Min } from './types'

describe('parse', () => {
  it('converts a padded time to minutes from midnight', () => {
    expect(parse('08:30')).toBe(510)
    expect(parse('00:00')).toBe(0)
    expect(parse('23:30')).toBe(1410)
  })

  it('accepts an unpadded hour', () => {
    expect(parse('9:30')).toBe(570)
  })

  it('rejects malformed input', () => {
    expect(() => parse('nope')).toThrow(/invalid time/i)
    expect(() => parse('25:00')).toThrow(/invalid time/i)
    expect(() => parse('08:61')).toThrow(/invalid time/i)
  })
})

describe('format', () => {
  it('pads to HH:MM', () => {
    expect(format(510 as Min)).toBe('08:30')
    expect(format(0 as Min)).toBe('00:00')
  })

  it('wraps past midnight for display but keeps ordering intact', () => {
    expect(format(1470 as Min)).toBe('00:30')
    expect(format(1440 as Min)).toBe('00:00')
    // The whole reason integers are used: 00:30 sorts after 23:00.
    expect(add(parse('23:00'), 90)).toBeGreaterThan(parse('23:00'))
    expect(format(add(parse('23:00'), 90) as Min)).toBe('00:30')
  })
})

describe('snap', () => {
  it('rounds to the nearest 30-minute slot', () => {
    expect(snap(0)).toBe(0)
    expect(snap(14)).toBe(0)
    expect(snap(15)).toBe(30)
    expect(snap(511)).toBe(510)
    expect(snap(525)).toBe(540)
  })

  it('never returns a negative slot', () => {
    expect(snap(-10)).toBe(0)
  })
})

describe('add', () => {
  it('adds minutes without string carry bugs', () => {
    expect(add(585 as Min, 30)).toBe(615) // 09:45 + 30 = 10:15
    expect(format(add(1380 as Min, 120) as Min)).toBe('01:00') // 23:00 + 2h
  })
})

describe('constants', () => {
  it('exposes the slot size and the day-end cap', () => {
    expect(SLOT).toBe(30)
    expect(MAX_DAY_END).toBe(1740) // 29:00
  })
})
