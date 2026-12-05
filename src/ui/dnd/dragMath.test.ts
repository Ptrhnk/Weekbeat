import { describe, expect, it } from 'vitest'
import type { Instance, Min, Weekday } from '@/domain/types'
import { clampDelta, landed, snapDelta } from './dragMath'

describe('clampDelta', () => {
  it('keeps the carried blocks inside the week', () => {
    const carried = { left: 100, right: 200, top: 50, bottom: 110 }
    const area = { left: 0, right: 700, top: 0, bottom: 1000 }
    expect(clampDelta({ x: -150, y: -80 }, carried, area)).toEqual({ x: -100, y: -50 })
    expect(clampDelta({ x: 600, y: 1000 }, carried, area)).toEqual({ x: 500, y: 890 })
    expect(clampDelta({ x: 20, y: 30 }, carried, area)).toEqual({ x: 20, y: 30 })
  })
})

describe('snapDelta', () => {
  it('rounds to whole days and slots', () => {
    expect(snapDelta({ x: 149, y: 47 }, 100)).toEqual({ dWeekday: 1, dStart: 30 })
    expect(snapDelta({ x: 151, y: -49 }, 100)).toEqual({ dWeekday: 2, dStart: -60 })
    expect(snapDelta({ x: 10, y: 10 }, 0)).toEqual({ dWeekday: 0, dStart: 0 })
  })

  it('a small move back toward the start is no move', () => {
    expect(snapDelta({ x: -10, y: -10 }, 100)).toEqual({ dWeekday: 0, dStart: 0 })
  })
})

const row = (id: string, weekday: number, startMin: number, templateId = 't'): Instance =>
  ({ id, templateId, weekday: weekday as Weekday, startMin: startMin as Min, durationMin: 60, deletedAt: null }) as Instance

describe('landed', () => {
  it('a move has landed once each row sits at its target', () => {
    const shift = { ids: ['a'], dWeekday: 1, dStart: 0, settling: { a: { weekday: 1, startMin: 600 } } }
    expect(landed(shift, [row('a', 0, 600)])).toBe(false)
    expect(landed(shift, [row('a', 1, 600)])).toBe(true)
  })

  it('a copy has landed only when a new row of the same activity sits at each target', () => {
    const shift = { ids: ['a'], dWeekday: 1, dStart: 0, copy: true, known: ['a'], settling: { a: { weekday: 1, startMin: 600 } } }
    expect(landed(shift, [row('a', 0, 600)])).toBe(false)
    expect(landed(shift, [row('a', 0, 600), row('b', 1, 600, 'other')])).toBe(false)
    expect(landed(shift, [row('a', 0, 600), row('b', 1, 600)])).toBe(true)
  })

  it('a row of the same activity already at the target is not the copy', () => {
    // A daily routine: the same activity at the same time the next day.
    const shift = { ids: ['a'], dWeekday: 1, dStart: 0, copy: true, known: ['a', 'x'], settling: { a: { weekday: 1, startMin: 600 } } }
    expect(landed(shift, [row('a', 0, 600), row('x', 1, 600)])).toBe(false)
    expect(landed(shift, [row('a', 0, 600), row('x', 1, 600), row('b', 1, 600)])).toBe(true)
  })
})
