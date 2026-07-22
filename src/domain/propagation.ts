import { dayBounds } from './collision'
import { SLOT } from './time'
import type { Instance, Routine } from './types'

export type PropagationMode = 'all' | 'unmodified' | 'none'

export type DurationUpdate = {
  id: string
  durationMin: number
  customDuration: boolean
}

/**
 * Which instances a template duration change would touch.
 * "unmodified" relies on the stored `customDuration` flag rather than comparing
 * against the template, because the template's own duration is what is moving.
 */
export function affectedInstances(
  instances: Instance[],
  templateId: string,
  mode: PropagationMode,
): Instance[] {
  if (mode === 'none') return []
  return instances.filter(
    (i) =>
      i.deletedAt === null &&
      i.templateId === templateId &&
      (mode === 'all' || !i.customDuration),
  )
}

/**
 * Compute the updates for a template duration change.
 * An instance whose new duration would run past its day's end is clamped to fit,
 * and its id is returned in `clamped` so the UI can report it.
 */
export function applyDurationChange(
  routine: Routine,
  instances: Instance[],
  templateId: string,
  newDurationMin: number,
  mode: PropagationMode,
): { updates: DurationUpdate[]; clamped: string[] } {
  if (newDurationMin % SLOT !== 0 || newDurationMin < SLOT) {
    throw new Error(`duration must be a positive multiple of ${SLOT}`)
  }

  const updates: DurationUpdate[] = []
  const clamped: string[] = []

  for (const instance of affectedInstances(instances, templateId, mode)) {
    const room = dayBounds(routine, instance.weekday).end - instance.startMin
    const duration = Math.min(newDurationMin, room)
    if (duration < newDurationMin) clamped.push(instance.id)
    updates.push({ id: instance.id, durationMin: duration, customDuration: false })
  }

  return { updates, clamped }
}
