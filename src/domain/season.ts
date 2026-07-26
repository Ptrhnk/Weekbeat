import { sortRoutines, type RoutineSort } from './routineSort'
import type { Routine, Season } from './types'

/** Canonical pair. Display order comes from `seasonOrder`, which follows the date. */
export const SEASONS: readonly Season[] = ['summer', 'winter']

/**
 * Which season the calendar is in. April through September is summer — the
 * meteorological split, near enough for deciding which half of the year a
 * routine belongs to.
 */
export function currentSeason(now: Date = new Date()): Season {
  const month = now.getMonth()
  return month >= 3 && month <= 8 ? 'summer' : 'winter'
}

/**
 * The season you are living in, then the other one. Everywhere seasons are
 * listed uses this — the overview's sections and the season toggles alike — so
 * the half of the year you are actually planning leads.
 */
export function seasonOrder(now: Date = new Date()): Season[] {
  return currentSeason(now) === 'summer' ? ['summer', 'winter'] : ['winter', 'summer']
}

export const SEASON_LABELS: Record<Season, string> = {
  winter: 'Winter',
  summer: 'Summer',
}

export function isSeason(value: unknown): value is Season {
  return value === 'winter' || value === 'summer'
}

/**
 * Routines predating the field — and rows synced from a device that has not
 * migrated — read as winter, the same default the v6 upgrade writes.
 */
export function routineSeason(routine: Routine): Season {
  return routine.season ?? 'winter'
}

export type SeasonGroup = { season: Season; routines: Routine[] }

/**
 * Split routines into their seasons, sorted within each. Both seasons come back
 * every time, empty or not: the two sections are the structure of the screen,
 * and hiding the empty one makes a single-season library look like an
 * ungrouped pile.
 */
export function groupRoutinesBySeason(
  routines: Routine[],
  sort: RoutineSort,
  now: Date = new Date(),
): SeasonGroup[] {
  return seasonOrder(now).map((season) => ({
    season,
    routines: sortRoutines(routines.filter((r) => routineSeason(r) === season), sort),
  }))
}
