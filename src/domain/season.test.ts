import { describe, expect, it } from 'vitest'
import { SEASONS, currentSeason, groupRoutinesBySeason, isSeason, routineSeason, seasonOrder } from './season'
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

const JULY = new Date('2026-07-26T12:00:00')
const JANUARY = new Date('2026-01-26T12:00:00')

describe('currentSeason', () => {
  it('calls April through September summer', () => {
    for (const month of [3, 4, 5, 6, 7, 8]) {
      expect(currentSeason(new Date(2026, month, 15))).toBe('summer')
    }
  })

  it('calls October through March winter', () => {
    for (const month of [9, 10, 11, 0, 1, 2]) {
      expect(currentSeason(new Date(2026, month, 15))).toBe('winter')
    }
  })

  it('turns over on the first of April and the first of October', () => {
    expect(currentSeason(new Date(2026, 2, 31))).toBe('winter')
    expect(currentSeason(new Date(2026, 3, 1))).toBe('summer')
    expect(currentSeason(new Date(2026, 8, 30))).toBe('summer')
    expect(currentSeason(new Date(2026, 9, 1))).toBe('winter')
  })
})

describe('seasonOrder', () => {
  it('leads with the season the calendar is in', () => {
    expect(seasonOrder(JULY)).toEqual(['summer', 'winter'])
    expect(seasonOrder(JANUARY)).toEqual(['winter', 'summer'])
  })

  it('always lists both, whichever way round', () => {
    for (const now of [JULY, JANUARY]) {
      expect([...seasonOrder(now)].sort()).toEqual([...SEASONS].sort())
    }
  })
})

describe('groupRoutinesBySeason', () => {
  it('leads with the current season, each sorted by the chosen mode', () => {
    const groups = groupRoutinesBySeason(
      [
        inSeason('Beach', 'summer', 100),
        inSeason('Ski', 'winter', 200),
        inSeason('Sailing', 'summer', 300),
        inSeason('Skating', 'winter', 400),
      ],
      'newest',
      JULY,
    )

    expect(groups.map((g) => g.season)).toEqual(['summer', 'winter'])
    expect(groups[0]!.routines.map((r) => r.name)).toEqual(['Sailing', 'Beach'])
    expect(groups[1]!.routines.map((r) => r.name)).toEqual(['Skating', 'Ski'])
  })

  it('applies the sort within each season, not across them', () => {
    const groups = groupRoutinesBySeason(
      [inSeason('Zebra', 'winter', 1), inSeason('Alpha', 'summer', 2), inSeason('Beta', 'winter', 3)],
      'name',
      JULY,
    )
    expect(groups[0]!.routines.map((r) => r.name)).toEqual(['Alpha'])
    expect(groups[1]!.routines.map((r) => r.name)).toEqual(['Beta', 'Zebra'])
  })

  it('keeps an empty season, so both sections always exist', () => {
    const groups = groupRoutinesBySeason([inSeason('Ski', 'winter', 1)], 'newest', JULY)
    expect(groups.map((g) => g.season)).toEqual(['summer', 'winter'])
    expect(groups[0]!.routines).toEqual([])
  })

  it('files routines with no season under winter', () => {
    const groups = groupRoutinesBySeason([routine('Legacy')], 'newest', JULY)
    expect(groups[1]!.season).toBe('winter')
    expect(groups[1]!.routines.map((r) => r.name)).toEqual(['Legacy'])
    expect(groups[0]!.routines).toEqual([])
  })

  it('flips the sections in winter', () => {
    const groups = groupRoutinesBySeason([inSeason('Ski', 'winter', 1)], 'newest', JANUARY)
    expect(groups.map((g) => g.season)).toEqual(['winter', 'summer'])
    expect(groups[0]!.routines.map((r) => r.name)).toEqual(['Ski'])
  })

  it('returns both empty sections for an empty list', () => {
    const groups = groupRoutinesBySeason([], 'newest', JULY)
    expect(groups.map((g) => g.season)).toEqual(['summer', 'winter'])
    expect(groups.every((g) => g.routines.length === 0)).toBe(true)
  })
})
