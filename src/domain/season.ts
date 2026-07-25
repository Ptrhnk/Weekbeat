import { sortRoutines, type RoutineSort } from './routineSort'
import type { Routine, Season } from './types'

/** Fixed order: the overview always lists winter before summer. */
export const SEASONS: readonly Season[] = ['winter', 'summer']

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
 * Split routines into their seasons, sorted within each. A season with nothing
 * in it is left out rather than rendered as an empty heading.
 */
export function groupRoutinesBySeason(routines: Routine[], sort: RoutineSort): SeasonGroup[] {
  return SEASONS
    .map((season) => ({
      season,
      routines: sortRoutines(routines.filter((r) => routineSeason(r) === season), sort),
    }))
    .filter((group) => group.routines.length > 0)
}
