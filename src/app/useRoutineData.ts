import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/data/db'
import type { Instance, Routine, Template } from '@/domain/types'

export type RoutineData = {
  routine: Routine | undefined
  routines: Routine[]
  templates: Template[]
  instances: Instance[]
  loading: boolean
}

/**
 * The single read path for the app. Every write through the repo re-runs these
 * queries automatically, so no cache invalidation exists anywhere in the UI.
 */
export function useRoutineData(): RoutineData {
  const routines = useLiveQuery(
    async () => (await db.routines.toArray()).filter((r) => r.deletedAt === null),
    [],
  )
  const routine = routines?.find((r) => r.isActive)

  const templates = useLiveQuery(
    async () =>
      // Archived templates stay in this list so the grid can still render their
      // placed instances (archiving hides a template from the palette, it does
      // not delete its instances). The palette filters archived out itself.
      (await db.templates.toArray())
        .filter((t) => t.deletedAt === null)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  )

  const instances = useLiveQuery(
    async () => {
      if (!routine) return []
      const rows = await db.instances.where('routineId').equals(routine.id).toArray()
      return rows.filter((i) => i.deletedAt === null)
    },
    [routine?.id],
  )

  return {
    routine,
    routines: routines ?? [],
    templates: templates ?? [],
    instances: instances ?? [],
    loading: routines === undefined || templates === undefined || instances === undefined,
  }
}

/** Stable identity, so a loading render does not invalidate downstream memos. */
const NO_INSTANCES: ReadonlyMap<string, Instance[]> = new Map()

/**
 * Every live instance grouped by routine. Only the routine overview needs rows
 * belonging to routines other than the active one, so this is a second query
 * rather than a widening of `useRoutineData` — the planner keeps reading just
 * the active routine, and this runs only while the overview is mounted.
 */
export function useInstancesByRoutine(): ReadonlyMap<string, Instance[]> {
  const grouped = useLiveQuery(async () => {
    const map = new Map<string, Instance[]>()
    for (const row of await db.instances.toArray()) {
      if (row.deletedAt !== null) continue
      const forRoutine = map.get(row.routineId)
      if (forRoutine) forRoutine.push(row)
      else map.set(row.routineId, [row])
    }
    return map
  }, [])

  return grouped ?? NO_INSTANCES
}
