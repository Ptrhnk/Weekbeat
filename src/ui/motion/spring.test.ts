import { describe, expect, it } from 'vitest'
import { CLOSE, OPEN, type Spring } from './spring'

const points = (s: Spring) => s.curve.slice('linear('.length, -1).split(', ').map(Number)

describe('springCurve', () => {
  it('times the open spring the user picked', () => {
    expect(OPEN.ms).toBe(475)
    expect(OPEN.arrive).toBe(134)
  })

  it('times the close spring', () => {
    expect(CLOSE.ms).toBe(401)
    expect(CLOSE.arrive).toBe(203)
  })

  it('samples 65 points from 0 to exactly 1', () => {
    expect(points(OPEN)).toHaveLength(65)
    expect(points(OPEN)[0]).toBe(0)
    expect(points(OPEN).at(-1)).toBe(1)
  })

  it('overshoots about 8.6% opening and 1.9% closing', () => {
    expect(Math.max(...points(OPEN))).toBeCloseTo(1.086, 2)
    expect(Math.max(...points(CLOSE))).toBeCloseTo(1.019, 2)
  })
})
