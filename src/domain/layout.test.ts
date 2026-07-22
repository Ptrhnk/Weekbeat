import { describe, expect, it } from 'vitest'
import { assignLanes } from './layout'
import type { Instance, Min, Weekday } from './types'

function inst(id: string, startMin: number, durationMin: number): Instance {
  return {
    id, routineId: 'r1', templateId: 't1', weekday: 0 as Weekday,
    startMin: startMin as Min, durationMin,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
  }
}

describe('assignLanes', () => {
  it('gives a lone instance a single full-width lane', () => {
    const result = assignLanes([inst('a', 600, 60)])
    expect(result).toEqual([{ instance: expect.objectContaining({ id: 'a' }), lane: 0, lanes: 1 }])
  })

  it('places two overlapping instances side by side', () => {
    const result = assignLanes([inst('a', 600, 60), inst('b', 630, 60)])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ])
  })

  it('keeps non-overlapping instances full width', () => {
    const result = assignLanes([inst('a', 600, 60), inst('b', 660, 60)])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([
      ['a', 0, 1],
      ['b', 0, 1],
    ])
  })

  it('reuses a freed lane in a chain of overlaps', () => {
    // a: 10:00-11:00, b: 10:30-11:30, c: 11:00-12:00 — c may reuse a's lane.
    const result = assignLanes([inst('a', 600, 60), inst('b', 630, 60), inst('c', 660, 60)])
    const byId = Object.fromEntries(result.map((r) => [r.instance.id, r]))
    expect(byId['a']!.lane).toBe(0)
    expect(byId['b']!.lane).toBe(1)
    expect(byId['c']!.lane).toBe(0)
    // All three are one connected cluster, so all report the same width.
    expect(result.every((r) => r.lanes === 2)).toBe(true)
  })

  it('sorts by start time regardless of input order', () => {
    const result = assignLanes([inst('b', 660, 60), inst('a', 600, 60)])
    expect(result.map((r) => r.instance.id)).toEqual(['a', 'b'])
  })

  it('ignores soft-deleted instances', () => {
    const deleted = { ...inst('a', 600, 60), deletedAt: 1 }
    expect(assignLanes([deleted])).toEqual([])
  })
})
