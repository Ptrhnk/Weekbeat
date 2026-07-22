import { describe, expect, it } from 'vitest'
import { canPlace, dayBounds, findConflicts, fitsInBounds, overlaps } from './collision'
import type { Instance, Min, Routine, Weekday } from './types'

const routine: Routine = {
  id: 'r1', name: 'Test', timezone: 'Europe/Prague',
  dayStart: 480 as Min, dayEnd: 1410 as Min,
  dayOverrides: { 5: { start: 600 as Min } },
  suggesterMode: 'tap-slot', publicToken: 'tok', isActive: true,
  updatedAt: 0, deletedAt: null, dirty: false,
}

function inst(over: Partial<Instance> & { id: string }): Instance {
  return {
    routineId: 'r1', templateId: 't1', weekday: 0 as Weekday,
    startMin: 600 as Min, durationMin: 60,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
    ...over,
  }
}

describe('overlaps', () => {
  it('detects a true overlap', () => {
    expect(overlaps({ start: 600 as Min, duration: 60 }, { start: 630 as Min, duration: 60 })).toBe(true)
  })

  it('treats touching edges as non-overlapping', () => {
    expect(overlaps({ start: 600 as Min, duration: 60 }, { start: 660 as Min, duration: 30 })).toBe(false)
  })
})

describe('dayBounds', () => {
  it('returns routine defaults when no override exists', () => {
    expect(dayBounds(routine, 0 as Weekday)).toEqual({ start: 480, end: 1410 })
  })

  it('applies a partial per-day override', () => {
    expect(dayBounds(routine, 5 as Weekday)).toEqual({ start: 600, end: 1410 })
  })
})

describe('fitsInBounds', () => {
  it('accepts a span inside the day', () => {
    expect(fitsInBounds(routine, 0 as Weekday, { start: 600 as Min, duration: 60 })).toBe(true)
  })

  it('rejects a span starting before the day', () => {
    expect(fitsInBounds(routine, 5 as Weekday, { start: 540 as Min, duration: 60 })).toBe(false)
  })

  it('rejects a span ending after the day', () => {
    expect(fitsInBounds(routine, 0 as Weekday, { start: 1380 as Min, duration: 60 })).toBe(false)
  })

  it('accepts a span past midnight when dayEnd allows it', () => {
    const late = { ...routine, dayEnd: 1500 as Min }
    expect(fitsInBounds(late, 0 as Weekday, { start: 1380 as Min, duration: 120 })).toBe(true)
  })
})

describe('findConflicts', () => {
  const existing = [
    inst({ id: 'a', weekday: 0 as Weekday, startMin: 600 as Min, durationMin: 60 }),
    inst({ id: 'b', weekday: 1 as Weekday, startMin: 600 as Min, durationMin: 60 }),
  ]

  it('only considers the same weekday', () => {
    const hits = findConflicts(existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(hits.map((i) => i.id)).toEqual(['a'])
  })

  it('excludes the instance being moved', () => {
    const hits = findConflicts(existing, { weekday: 0 as Weekday, start: 600 as Min, duration: 60, ignoreId: 'a' })
    expect(hits).toEqual([])
  })

  it('ignores soft-deleted instances', () => {
    const deleted = [inst({ id: 'a', deletedAt: 123 })]
    expect(findConflicts(deleted, { weekday: 0 as Weekday, start: 600 as Min, duration: 60 })).toEqual([])
  })
})

describe('canPlace', () => {
  it('allows a placement onto empty space', () => {
    expect(canPlace(routine, [], { weekday: 0 as Weekday, start: 600 as Min, duration: 60 }))
      .toEqual({ ok: true, overlapping: [] })
  })

  it('allows an overlap with a free instance and reports it', () => {
    const existing = [inst({ id: 'a' })]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(result.ok).toBe(true)
    expect(result.ok && result.overlapping.map((i) => i.id)).toEqual(['a'])
  })

  it('rejects an overlap with a pinned instance', () => {
    const existing = [inst({ id: 'a', pinned: true })]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(result).toEqual({ ok: false, reason: 'pinned-conflict', blockers: [existing[0]] })
  })

  it('rejects a placement outside the day bounds', () => {
    const result = canPlace(routine, [], { weekday: 0 as Weekday, start: 1380 as Min, duration: 60 })
    expect(result).toEqual({ ok: false, reason: 'out-of-bounds', blockers: [] })
  })

  it('rejects an unaligned start', () => {
    const result = canPlace(routine, [], { weekday: 0 as Weekday, start: 615 as Min, duration: 60 })
    expect(result).toEqual({ ok: false, reason: 'unaligned', blockers: [] })
  })
})
