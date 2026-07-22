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
 * How much room an instance has to grow: up to its day's end, but never across
 * a pinned instance. Floored onto the slot grid, so the result is always a legal
 * duration. May return 0 when there is no room at all.
 */
function roomFor(routine: Routine, instances: Instance[], instance: Instance): number {
  const nextPinnedStart = instances
    .filter(
      (other) =>
        other.deletedAt === null &&
        other.pinned &&
        other.id !== instance.id &&
        other.routineId === instance.routineId &&
        other.weekday === instance.weekday &&
        other.startMin >= instance.startMin,
    )
    .reduce((earliest, other) => Math.min(earliest, other.startMin), Infinity)

  const limit = Math.min(dayBounds(routine, instance.weekday).end, nextPinnedStart)
  return Math.max(0, Math.floor((limit - instance.startMin) / SLOT) * SLOT)
}

/**
 * Compute the updates for a template duration change.
 *
 * An instance that cannot take the full new duration — because its day ends, or
 * because a pinned instance sits in the way — is clamped to what fits and its id
 * is returned in `clamped`. An instance with no room at all gets no update and is
 * still reported, so the UI can say what it could not do.
 *
 * Pins constrain propagation for the same reason they constrain drag-and-drop:
 * the invariant is that nothing overlaps a pinned instance, and it would be
 * incoherent for `canPlace` to reject geometry that this function creates.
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

  // The library is global but bounds are per-routine, so only this routine's
  // instances may be measured against this routine's day.
  const mine = instances.filter((i) => i.routineId === routine.id)

  for (const instance of affectedInstances(mine, templateId, mode)) {
    const room = roomFor(routine, mine, instance)
    if (room < SLOT) {
      clamped.push(instance.id)
      continue
    }
    const duration = Math.min(newDurationMin, room)
    if (duration < newDurationMin) clamped.push(instance.id)
    updates.push({ id: instance.id, durationMin: duration, customDuration: false })
  }

  return { updates, clamped }
}
