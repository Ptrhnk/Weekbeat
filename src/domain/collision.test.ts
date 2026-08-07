import { describe, expect, it } from 'vitest'
import { canPlace, dayBounds, durationThatFits, findConflicts, fitsInBounds, overlaps } from './collision'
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
    customDuration: false,
    updatedAt: 0, deletedAt: null, dirty: false,
    ...over,
  }
}

describe('durationThatFits', () => {
  it('leaves a length that fits alone', () => {
    expect(durationThatFits(routine, 0 as Weekday, 600 as Min, 90)).toBe(90)
  })

  it('trims a length that would run past the end of the day', () => {
    // The day ends at 23:30, so 23:00 has half an hour in it.
    expect(durationThatFits(routine, 0 as Weekday, 1380 as Min, 90)).toBe(30)
  })

  it('never goes below a single slot', () => {
    expect(durationThatFits(routine, 0 as Weekday, 1410 as Min, 90)).toBe(30)
  })

  it("reads the weekday's own end when it has one", () => {
    const short: Routine = { ...routine, dayOverrides: { 2: { end: 1200 as Min } } }
    expect(durationThatFits(short, 2 as Weekday, 1170 as Min, 120)).toBe(30)
    expect(durationThatFits(short, 0 as Weekday, 1170 as Min, 120)).toBe(120)
  })
})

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

  it('allows an overlap with an existing instance and reports it', () => {
    const existing = [inst({ id: 'a' })]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(result.ok).toBe(true)
    expect(result.ok && result.overlapping.map((i) => i.id)).toEqual(['a'])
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

describe('canPlace duration validation', () => {
  it('rejects a zero-length placement', () => {
    expect(canPlace(routine, [], { weekday: 0 as Weekday, start: 600 as Min, duration: 0 }))
      .toEqual({ ok: false, reason: 'invalid-duration', blockers: [] })
  })

  it('rejects a negative-length placement rather than reporting no conflicts', () => {
    // `overlaps` on a negative span is always false, so without the guard this
    // would come back ok with an empty `overlapping` list despite sitting
    // squarely inside the existing instance.
    const existing = [inst({ id: 'a', startMin: 540 as Min, durationMin: 120 })]
    expect(canPlace(routine, existing, { weekday: 0 as Weekday, start: 600 as Min, duration: -60 }))
      .toEqual({ ok: false, reason: 'invalid-duration', blockers: [] })
  })

  it('rejects an unaligned duration', () => {
    expect(canPlace(routine, [], { weekday: 0 as Weekday, start: 600 as Min, duration: 45 }))
      .toEqual({ ok: false, reason: 'unaligned', blockers: [] })
  })
})

describe('canPlace with ignoreId', () => {
  it('lets an instance grow in place without conflicting with itself', () => {
    const existing = [inst({ id: 'a', startMin: 600 as Min, durationMin: 60 })]
    expect(canPlace(routine, existing, { weekday: 0 as Weekday, start: 600 as Min, duration: 120, ignoreId: 'a' }))
      .toEqual({ ok: true, overlapping: [] })
  })

  it('still reports a neighbour it grows into, while ignoring itself', () => {
    const existing = [
      inst({ id: 'a', startMin: 600 as Min, durationMin: 60 }),
      inst({ id: 'b', startMin: 720 as Min, durationMin: 60 }),
    ]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 600 as Min, duration: 180, ignoreId: 'a' })
    expect(result.ok).toBe(true)
    expect(result.ok && result.overlapping.map((i) => i.id)).toEqual(['b'])
  })
})

describe('soft-deleted instances are invisible', () => {
  it('does not report a deleted instance as overlapping', () => {
    const ghost = [inst({ id: 'p', deletedAt: 1 })]
    expect(canPlace(routine, ghost, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 }))
      .toEqual({ ok: true, overlapping: [] })
  })
})

describe('fitsInBounds at the exact start boundary', () => {
  it('accepts a span starting exactly at the day start', () => {
    expect(fitsInBounds(routine, 5 as Weekday, { start: 600 as Min, duration: 60 })).toBe(true)
  })

  it('rejects a span starting one slot before the day start', () => {
    expect(fitsInBounds(routine, 5 as Weekday, { start: 570 as Min, duration: 60 })).toBe(false)
  })
})
