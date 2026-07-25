import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_PALETTE_WIDTH, MAX_PALETTE_WIDTH, MIN_PALETTE_WIDTH, PALETTE_WIDTH_KEY,
  clampPaletteWidth, readPaletteWidth,
} from './usePaletteWidth'

beforeEach(() => localStorage.clear())

describe('clampPaletteWidth', () => {
  it('passes a width already in range through, rounded to whole pixels', () => {
    expect(clampPaletteWidth(240.4)).toBe(240)
  })

  it('holds the ends of the range', () => {
    expect(clampPaletteWidth(10)).toBe(MIN_PALETTE_WIDTH)
    expect(clampPaletteWidth(9000)).toBe(MAX_PALETTE_WIDTH)
  })

  it('falls back rather than propagating a non-number', () => {
    expect(clampPaletteWidth(NaN)).toBe(DEFAULT_PALETTE_WIDTH)
    expect(clampPaletteWidth(Infinity)).toBe(DEFAULT_PALETTE_WIDTH)
  })
})

describe('readPaletteWidth', () => {
  it('defaults when nothing is stored', () => {
    expect(readPaletteWidth()).toBe(DEFAULT_PALETTE_WIDTH)
  })

  it('reads a stored width', () => {
    localStorage.setItem(PALETTE_WIDTH_KEY, '260')
    expect(readPaletteWidth()).toBe(260)
  })

  it('clamps a stored width that is out of range', () => {
    // A key left by a build with different limits must not bring back a palette
    // too narrow to use or wider than the window.
    localStorage.setItem(PALETTE_WIDTH_KEY, '4')
    expect(readPaletteWidth()).toBe(MIN_PALETTE_WIDTH)
    localStorage.setItem(PALETTE_WIDTH_KEY, '5000')
    expect(readPaletteWidth()).toBe(MAX_PALETTE_WIDTH)
  })

  it('defaults on a value that is not a number at all', () => {
    localStorage.setItem(PALETTE_WIDTH_KEY, 'wide')
    expect(readPaletteWidth()).toBe(DEFAULT_PALETTE_WIDTH)
  })
})
