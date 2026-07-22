import { describe, expect, it } from 'vitest'
import { affectedInstances, applyDurationChange } from './propagation'
import type { Instance, Min, Routine, Weekday } from './types'

const routine: Routine = {
  id: 'r1', name: 'Test', timezone: 'Europe/Prague',
  dayStart: 480 as Min, dayEnd: 1410 as Min, dayOverrides: {},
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

const instances = [
  inst({ id: 'a' }),
  inst({ id: 'b', durationMin: 90, customDuration: true }),
  inst({ id: 'c', templateId: 't2' }),
  inst({ id: 'd', deletedAt: 5 }),
]

describe('affectedInstances', () => {
  it('returns nothing for mode "none"', () => {
    expect(affectedInstances(instances, 't1', 'none')).toEqual([])
  })

  it('returns every live instance of the template for mode "all"', () => {
    expect(affectedInstances(instances, 't1', 'all').map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('returns only uncustomised instances for mode "unmodified"', () => {
    expect(affectedInstances(instances, 't1', 'unmodified').map((i) => i.id)).toEqual(['a'])
  })

  it('never touches another template', () => {
    expect(affectedInstances(instances, 't1', 'all').some((i) => i.id === 'c')).toBe(false)
  })
})

describe('applyDurationChange', () => {
  it('produces no updates for mode "none"', () => {
    expect(applyDurationChange(routine, instances, 't1', 120, 'none')).toEqual({ updates: [], clamped: [] })
  })

  it('sets the new duration and clears the custom flag', () => {
    const { updates } = applyDurationChange(routine, instances, 't1', 120, 'all')
    expect(updates).toEqual([
      { id: 'a', durationMin: 120, customDuration: false },
      { id: 'b', durationMin: 120, customDuration: false },
    ])
  })

  it('skips customised instances in mode "unmodified"', () => {
    const { updates } = applyDurationChange(routine, instances, 't1', 120, 'unmodified')
    expect(updates.map((u) => u.id)).toEqual(['a'])
  })

  it('clamps a duration that would run past the day end and reports it', () => {
    const late = [inst({ id: 'x', startMin: 1350 as Min, durationMin: 30 })]
    const { updates, clamped } = applyDurationChange(routine, late, 't1', 180, 'all')
    // dayEnd 1410 − start 1350 = 60 minutes of room.
    expect(updates).toEqual([{ id: 'x', durationMin: 60, customDuration: false }])
    expect(clamped).toEqual(['x'])
  })

  it('respects a per-day bound override when clamping', () => {
    const bounded = { ...routine, dayOverrides: { 0: { end: 1200 as Min } } }
    const late = [inst({ id: 'x', startMin: 1140 as Min, durationMin: 30 })]
    const { updates, clamped } = applyDurationChange(bounded, late, 't1', 180, 'all')
    expect(updates).toEqual([{ id: 'x', durationMin: 60, customDuration: false }])
    expect(clamped).toEqual(['x'])
  })

  it('rejects a duration that is not a multiple of the slot', () => {
    expect(() => applyDurationChange(routine, instances, 't1', 45, 'all')).toThrow(/multiple of 30/i)
  })
})
