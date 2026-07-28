import type { Instance } from './types'

/**
 * A week you repeat is mostly the same every day, and the eye does not need
 * help finding the fifth identical breakfast. What it is scanning for is the
 * thing that only happens on Tuesday.
 *
 * An activity placed at the same time on this many weekdays or more counts as
 * part of the week's rhythm; anything rarer is what makes a given day itself.
 * Four is deliberate: three days is still "sometimes", but four out of seven is
 * a habit you stop reading.
 */
export const RHYTHM_DAYS = 4

const key = (instance: Instance) => `${instance.templateId}@${instance.startMin}`

/**
 * The instances worth standing out — the ones NOT part of the week's rhythm.
 *
 * Grouped by activity *and* start time, so a Workout that runs every morning is
 * rhythm while the one Saturday evening session is not. Deleted rows never
 * count towards a group, and never stand out.
 */
export function standoutInstances(instances: Instance[]): Set<string> {
  const days = new Map<string, Set<number>>()
  const live = instances.filter((i) => i.deletedAt === null)
  for (const instance of live) {
    const group = days.get(key(instance)) ?? new Set<number>()
    group.add(instance.weekday)
    days.set(key(instance), group)
  }
  return new Set(
    live.filter((i) => (days.get(key(i))?.size ?? 0) < RHYTHM_DAYS).map((i) => i.id),
  )
}
