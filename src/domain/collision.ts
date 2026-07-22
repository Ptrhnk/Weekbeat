import { SLOT } from './time'
import type { Instance, Min, Routine, Span, Weekday } from './types'

export type Placement = {
  weekday: Weekday
  start: Min
  duration: number
  /** Instance id to exclude — the one currently being moved or resized. */
  ignoreId?: string
}

export type PlacementResult =
  | { ok: true; overlapping: Instance[] }
  | {
      ok: false
      reason: 'out-of-bounds' | 'pinned-conflict' | 'unaligned' | 'invalid-duration'
      blockers: Instance[]
    }

export function overlaps(a: Span, b: Span): boolean {
  return a.start < b.start + b.duration && b.start < a.start + a.duration
}

export function dayBounds(routine: Routine, weekday: Weekday): { start: Min; end: Min } {
  const override = routine.dayOverrides[weekday]
  return {
    start: override?.start ?? routine.dayStart,
    end: override?.end ?? routine.dayEnd,
  }
}

export function fitsInBounds(routine: Routine, weekday: Weekday, span: Span): boolean {
  const { start, end } = dayBounds(routine, weekday)
  return span.start >= start && span.start + span.duration <= end
}

/**
 * Instances overlapping a placement. Collision is always within a single weekday,
 * because an instance never wraps into the next column.
 */
export function findConflicts(instances: Instance[], placement: Placement): Instance[] {
  const candidate: Span = { start: placement.start, duration: placement.duration }
  return instances.filter(
    (i) =>
      i.deletedAt === null &&
      i.id !== placement.ignoreId &&
      i.weekday === placement.weekday &&
      overlaps({ start: i.startMin, duration: i.durationMin }, candidate),
  )
}

export function canPlace(routine: Routine, instances: Instance[], placement: Placement): PlacementResult {
  // Checked before alignment: 0 and -60 are both multiples of 30, and `overlaps`
  // on a zero- or negative-length span is always false — so without this guard a
  // resize dragged to zero height would sail straight through the pinned check.
  if (placement.duration < SLOT || placement.start < 0) {
    return { ok: false, reason: 'invalid-duration', blockers: [] }
  }
  if (placement.start % SLOT !== 0 || placement.duration % SLOT !== 0) {
    return { ok: false, reason: 'unaligned', blockers: [] }
  }
  if (!fitsInBounds(routine, placement.weekday, { start: placement.start, duration: placement.duration })) {
    return { ok: false, reason: 'out-of-bounds', blockers: [] }
  }
  const conflicts = findConflicts(instances, placement)
  const pinned = conflicts.filter((i) => i.pinned)
  if (pinned.length > 0) {
    return { ok: false, reason: 'pinned-conflict', blockers: pinned }
  }
  return { ok: true, overlapping: conflicts }
}
