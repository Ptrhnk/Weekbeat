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
      reason: 'out-of-bounds' | 'unaligned' | 'invalid-duration'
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

/**
 * How long a block starting here may be: what was wanted, or the room left
 * before the day ends, whichever is shorter.
 *
 * The floor is one `SLOT`, and it is never reached in practice — a slot only
 * exists where a whole slot fits — but placing something too short to be legal
 * would be a worse answer than placing something that overruns by a minute.
 */
export function durationThatFits(
  routine: Routine, weekday: Weekday, startMin: Min, wanted: number,
): number {
  const room = dayBounds(routine, weekday).end - startMin
  return Math.max(SLOT, Math.min(wanted, room))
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

/**
 * Whether a placement is legal, and what it would overlap.
 *
 * Overlaps never reject: two activities may share a slot, and the grid lays
 * them out side by side. Callers use `overlapping` to warn, not to block. Only
 * the day's bounds, the 30-minute grid and a minimum length can refuse.
 */
export function canPlace(routine: Routine, instances: Instance[], placement: Placement): PlacementResult {
  // Checked before alignment: 0 and -60 are both multiples of 30, and `overlaps`
  // on a zero- or negative-length span is always false, so a resize dragged to
  // zero height would otherwise report no conflicts at all.
  if (placement.duration < SLOT || placement.start < 0) {
    return { ok: false, reason: 'invalid-duration', blockers: [] }
  }
  if (placement.start % SLOT !== 0 || placement.duration % SLOT !== 0) {
    return { ok: false, reason: 'unaligned', blockers: [] }
  }
  if (!fitsInBounds(routine, placement.weekday, { start: placement.start, duration: placement.duration })) {
    return { ok: false, reason: 'out-of-bounds', blockers: [] }
  }
  return { ok: true, overlapping: findConflicts(instances, placement) }
}
