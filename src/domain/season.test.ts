import { describe, expect, it } from 'vitest'
import { SEASONS, groupRoutinesBySeason, isSeason, routineSeason } from './season'
import type { Min, Routine, Season } from './types'

function routine(name: string, patch: Partial<Routine> = {}): Routine {
  return {
    id: name,
    name,
    timezone: 'Europe/Prague',
    dayStart: 480 as Min,
    dayEnd: 1200 as Min,
    dayOverrides: {},
    suggesterMode: 'tap-slot',
    iconStyle: 'mono',
    publicToken: `tok-${name}`,
    isActive: false,
    updatedAt: 0,
    deletedAt: null,
    dirty: false,
    ...patch,
  }
}

const inSeason = (name: string, season: Season, createdAt: number) =>
  routine(name, { season, createdAt })

describe('routineSeason', () => {
  it('reads the stored season', () => {
    expect(routineSeason(routine('A', { season: 'summer' }))).toBe('summer')
  })

  it('treats a routine without one as winter, matching the v6 backfill', () => {
    expect(routineSeason(routine('A'))).toBe('winter')
  })
})

describe('isSeason', () => {
  it('accepts the two seasons and nothing else', () => {
    for (const season of SEASONS) expect(isSeason(season)).toBe(true)
    expect(isSeason('autumn')).toBe(false)
    expect(isSeason(undefined)).toBe(false)
  })
})

describe('groupRoutinesBySeason', () => {
  it('returns winter first, then summer, each sorted by the chosen mode', () => {
    const groups = groupRoutinesBySeason(
      [
        inSeason('Beach', 'summer', 100),
        inSeason('Ski', 'winter', 200),
        inSeason('Sailing', 'summer', 300),
        inSeason('Skating', 'winter', 400),
      ],
      'newest',
    )

    expect(groups.map((g) => g.season)).toEqual(['winter', 'summer'])
    expect(groups[0]!.routines.map((r) => r.name)).toEqual(['Skating', 'Ski'])
    expect(groups[1]!.routines.map((r) => r.name)).toEqual(['Sailing', 'Beach'])
  })

  it('applies the sort within each season, not across them', () => {
    const groups = groupRoutinesBySeason(
      [inSeason('Zebra', 'winter', 1), inSeason('Alpha', 'summer', 2), inSeason('Beta', 'winter', 3)],
      'name',
    )
    expect(groups[0]!.routines.map((r) => r.name)).toEqual(['Beta', 'Zebra'])
    expect(groups[1]!.routines.map((r) => r.name)).toEqual(['Alpha'])
  })

  it('keeps an empty season, so both sections always exist', () => {
    const groups = groupRoutinesBySeason([inSeason('Ski', 'winter', 1)], 'newest')
    expect(groups.map((g) => g.season)).toEqual(['winter', 'summer'])
    expect(groups[1]!.routines).toEqual([])
  })

  it('files routines with no season under winter', () => {
    const groups = groupRoutinesBySeason([routine('Legacy')], 'newest')
    expect(groups[0]!.season).toBe('winter')
    expect(groups[0]!.routines.map((r) => r.name)).toEqual(['Legacy'])
    expect(groups[1]!.routines).toEqual([])
  })

  it('returns both empty sections for an empty list', () => {
    const groups = groupRoutinesBySeason([], 'newest')
    expect(groups.map((g) => g.season)).toEqual(['winter', 'summer'])
    expect(groups.every((g) => g.routines.length === 0)).toBe(true)
  })
})
