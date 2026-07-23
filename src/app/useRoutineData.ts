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
      (await db.templates.toArray())
        .filter((t) => t.deletedAt === null && !t.archived)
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
