import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import { WEEKDAYS, type Instance, type Min, type Routine, type Template, type Weekday } from '@/domain/types'

/** One instance reduced to the percentages a thumbnail needs to draw it. */
export type ThumbBlock = {
  id: string
  weekday: Weekday
  /** Offset from the top of the span, 0–100. */
  topPct: number
  heightPct: number
  /** Offset within its own day column, 0–100. */
  leftPct: number
  widthPct: number
  color: string
}

/**
 * The union of every weekday's bounds — the same span `WeekGrid` rules its rows
 * over, so a thumbnail is a true miniature of the planner rather than a
 * differently-scaled drawing of the same data.
 */
export function thumbnailSpan(routine: Routine): { start: Min; end: Min } {
  const all = WEEKDAYS.map((d) => dayBounds(routine, d))
  return {
    start: Math.min(...all.map((b) => b.start)) as Min,
    end: Math.max(...all.map((b) => b.end)) as Min,
  }
}

/**
 * Lay a routine's instances out as percentages of its span. Everything is
 * relative, so the same block list renders at any tile size — no pixel row
 * height, no re-layout on resize.
 */
export function thumbnailBlocks(
  routine: Routine,
  instances: Instance[],
  templatesById: Map<string, Template>,
): ThumbBlock[] {
  const span = thumbnailSpan(routine)
  const minutes = span.end - span.start
  if (minutes <= 0) return []

  const blocks: ThumbBlock[] = []
  for (const weekday of WEEKDAYS) {
    const forDay = instances.filter((i) => i.weekday === weekday && i.deletedAt === null)
    for (const { instance, lane, lanes } of assignLanes(forDay)) {
      const template = templatesById.get(instance.templateId)
      // An instance whose template was hard-deleted has no colour to draw with;
      // the planner grid skips it the same way.
      if (!template) continue

      const topPct = ((instance.startMin - span.start) / minutes) * 100
      const rawHeight = (instance.durationMin / minutes) * 100
      blocks.push({
        id: instance.id,
        weekday,
        topPct,
        // A per-day override can end after the shared span does; stop the block
        // at the frame instead of letting it bleed out of the tile.
        heightPct: Math.min(rawHeight, 100 - topPct),
        leftPct: (lane / lanes) * 100,
        widthPct: 100 / lanes,
        color: template.color,
      })
    }
  }
  return blocks
}
