import { canPlace } from '@/domain/collision'
import { applyDurationChange, type PropagationMode } from '@/domain/propagation'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { db } from './db'

const now = () => Date.now()
const newId = () => crypto.randomUUID()
const newToken = () => crypto.randomUUID().replace(/-/g, '')

/** Every write goes through this so v2's sync engine has a change set. */
function touched<T extends object>(patch: T) {
  return { ...patch, updatedAt: now(), dirty: true }
}

async function liveInstances(routineId: string): Promise<Instance[]> {
  const rows = await db.instances.where('routineId').equals(routineId).toArray()
  return rows.filter((i) => i.deletedAt === null)
}

async function requireRoutine(id: string): Promise<Routine> {
  const routine = await db.routines.get(id)
  if (!routine) throw new Error(`routine not found: ${id}`)
  return routine
}

async function requireInstance(id: string): Promise<Instance> {
  const instance = await db.instances.get(id)
  if (!instance) throw new Error(`instance not found: ${id}`)
  return instance
}

// ---------------------------------------------------------------- templates

export async function createTemplate(input: {
  name: string
  icon: string
  color: string
  defaultDurationMin: number
}): Promise<Template> {
  const template: Template = {
    id: newId(),
    ...input,
    archived: false,
    ...touched({}),
    deletedAt: null,
  }
  await db.templates.add(template)
  return template
}

export async function updateTemplate(
  id: string,
  patch: Partial<Pick<Template, 'name' | 'icon' | 'color' | 'archived'>>,
): Promise<void> {
  await db.templates.update(id, touched(patch))
}

/**
 * Change a template's default duration and propagate to instances across
 * every routine, since the library is global but bounds are per-routine.
 * Returns the ids of instances whose new duration had to be clamped to fit.
 */
export async function changeTemplateDuration(
  templateId: string,
  newDurationMin: number,
  mode: PropagationMode,
): Promise<{ clamped: string[] }> {
  const routines = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
  const clamped: string[] = []

  await db.transaction('rw', db.templates, db.instances, async () => {
    await db.templates.update(templateId, touched({ defaultDurationMin: newDurationMin }))

    for (const routine of routines) {
      const instances = await liveInstances(routine.id)
      const result = applyDurationChange(routine, instances, templateId, newDurationMin, mode)
      clamped.push(...result.clamped)
      for (const update of result.updates) {
        await db.instances.update(update.id, touched({
          durationMin: update.durationMin,
          customDuration: update.customDuration,
        }))
      }
    }
  })

  return { clamped }
}

export async function deleteTemplate(id: string): Promise<void> {
  const deletedAt = now()
  await db.transaction('rw', db.templates, db.instances, async () => {
    await db.templates.update(id, touched({ deletedAt }))
    const affected = await db.instances.where('templateId').equals(id).toArray()
    for (const instance of affected) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }
  })
}

// ----------------------------------------------------------------- routines

export async function createRoutine(input: {
  name: string
  timezone?: string
}): Promise<Routine> {
  const routine: Routine = {
    id: newId(),
    name: input.name,
    timezone: input.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    dayStart: 480 as Min,
    dayEnd: 1410 as Min,
    dayOverrides: {},
    suggesterMode: 'tap-slot',
    publicToken: newToken(),
    isActive: true,
    ...touched({}),
    deletedAt: null,
  }
  await db.transaction('rw', db.routines, async () => {
    const others = await db.routines.toArray()
    for (const other of others) {
      if (other.isActive) await db.routines.update(other.id, touched({ isActive: false }))
    }
    await db.routines.add(routine)
  })
  return routine
}

export async function updateRoutine(
  id: string,
  patch: Partial<Pick<Routine, 'name' | 'dayStart' | 'dayEnd' | 'dayOverrides' | 'timezone' | 'suggesterMode'>>,
): Promise<void> {
  await db.routines.update(id, touched(patch))
}

export async function setActiveRoutine(id: string): Promise<void> {
  await db.transaction('rw', db.routines, async () => {
    for (const routine of await db.routines.toArray()) {
      const shouldBeActive = routine.id === id
      if (routine.isActive !== shouldBeActive) {
        await db.routines.update(routine.id, touched({ isActive: shouldBeActive }))
      }
    }
  })
}

export async function duplicateRoutine(id: string, name: string): Promise<Routine> {
  const source = await requireRoutine(id)
  const copy: Routine = {
    ...source,
    id: newId(),
    name,
    publicToken: newToken(),
    isActive: true,
    ...touched({}),
    deletedAt: null,
  }
  await db.transaction('rw', db.routines, db.instances, async () => {
    for (const routine of await db.routines.toArray()) {
      if (routine.isActive) await db.routines.update(routine.id, touched({ isActive: false }))
    }
    await db.routines.add(copy)
    const sourceInstances = await liveInstances(id)
    await db.instances.bulkAdd(
      sourceInstances.map((i) => ({ ...i, id: newId(), routineId: copy.id, ...touched({}), deletedAt: null })),
    )
  })
  return copy
}

export async function deleteRoutine(id: string): Promise<void> {
  const deletedAt = now()
  await db.transaction('rw', db.routines, db.instances, async () => {
    await db.routines.update(id, touched({ deletedAt, isActive: false }))
    for (const instance of await liveInstances(id)) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }
  })
}

// ---------------------------------------------------------------- instances

function assertPlaceable(
  routine: Routine,
  instances: Instance[],
  placement: { weekday: Weekday; start: Min; duration: number; ignoreId?: string },
): void {
  const result = canPlace(routine, instances, placement)
  if (result.ok) return
  const messages = {
    'out-of-bounds': 'placement is outside the day bounds',
    'pinned-conflict': 'placement overlaps a pinned instance',
    'unaligned': 'placement is not aligned to the 30-minute grid',
    'invalid-duration': 'duration must be at least 30 minutes',
  } as const
  throw new Error(messages[result.reason])
}

export async function addInstance(input: {
  routineId: string
  templateId: string
  weekday: Weekday
  startMin: Min
  durationMin?: number
}): Promise<Instance> {
  const routine = await requireRoutine(input.routineId)
  const template = await db.templates.get(input.templateId)
  if (!template) throw new Error(`template not found: ${input.templateId}`)

  const durationMin = input.durationMin ?? template.defaultDurationMin
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: input.weekday, start: input.startMin, duration: durationMin,
  })

  const instance: Instance = {
    id: newId(),
    routineId: input.routineId,
    templateId: input.templateId,
    weekday: input.weekday,
    startMin: input.startMin,
    durationMin,
    customDuration: input.durationMin !== undefined && input.durationMin !== template.defaultDurationMin,
    pinned: false,
    ...touched({}),
    deletedAt: null,
  }
  await db.instances.add(instance)
  return instance
}

export async function moveInstance(id: string, weekday: Weekday, startMin: Min): Promise<void> {
  const instance = await requireInstance(id)
  if (instance.pinned) throw new Error('cannot move a pinned instance; unpin it first')
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday, start: startMin, duration: instance.durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ weekday, startMin }))
}

export async function resizeInstance(id: string, durationMin: number): Promise<void> {
  const instance = await requireInstance(id)
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: instance.weekday, start: instance.startMin, duration: durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ durationMin, customDuration: true }))
}

export async function resetInstanceDuration(id: string): Promise<void> {
  const instance = await requireInstance(id)
  const template = await db.templates.get(instance.templateId)
  if (!template) throw new Error(`template not found: ${instance.templateId}`)
  await db.instances.update(id, touched({
    durationMin: template.defaultDurationMin,
    customDuration: false,
  }))
}

export async function setPinned(id: string, pinned: boolean): Promise<void> {
  await db.instances.update(id, touched({ pinned }))
}

export async function deleteInstance(id: string): Promise<void> {
  await db.instances.update(id, touched({ deletedAt: now() }))
}
