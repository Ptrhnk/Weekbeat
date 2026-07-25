import type { Routine } from './types'

export const ROUTINE_SORTS = ['newest', 'name', 'last-used'] as const
export type RoutineSort = (typeof ROUTINE_SORTS)[number]

export const ROUTINE_SORT_LABELS: Record<RoutineSort, string> = {
  newest: 'Newest',
  name: 'Name',
  'last-used': 'Last used',
}

export function isRoutineSort(value: unknown): value is RoutineSort {
  return typeof value === 'string' && (ROUTINE_SORTS as readonly string[]).includes(value)
}

/**
 * Rows written before these stamps existed — and rows synced down from a device
 * that has not migrated — carry neither. `updatedAt` is the closest thing either
 * one has to a timestamp, so it stands in rather than sorting them to the end.
 */
export function routineCreatedAt(routine: Routine): number {
  return routine.createdAt ?? routine.updatedAt
}

export function routineLastUsedAt(routine: Routine): number {
  return routine.lastUsedAt ?? routine.updatedAt
}

/** Returns a new array; the caller's list is left alone. */
export function sortRoutines(routines: Routine[], sort: RoutineSort): Routine[] {
  const byName = (a: Routine, b: Routine) => a.name.localeCompare(b.name)

  return [...routines].sort((a, b) => {
    switch (sort) {
      case 'name':
        return byName(a, b)
      // Equal timestamps fall through to the name, so two routines made in the
      // same millisecond — a duplicate, say — never swap places between renders.
      case 'last-used':
        return routineLastUsedAt(b) - routineLastUsedAt(a) || byName(a, b)
      case 'newest':
        return routineCreatedAt(b) - routineCreatedAt(a) || byName(a, b)
    }
  })
}
