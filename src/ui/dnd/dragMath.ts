import type { DragShift } from '@/app/store'
import { SLOT } from '@/domain/time'
import type { Instance } from '@/domain/types'
import { ROW_HEIGHT } from '@/ui/grid/geometry'

export type Rect = { left: number; top: number; right: number; bottom: number }
type Delta = { x: number; y: number }

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

/** The pointer's offset, held so the carried blocks never leave the week. */
export function clampDelta(delta: Delta, carried: Rect, area: Rect): Delta {
  return {
    x: clamp(delta.x, area.left - carried.left, area.right - carried.right),
    y: clamp(delta.y, area.top - carried.top, area.bottom - carried.bottom),
  }
}

/** The move a drop makes: whole days across, whole slots down. `|| 0` drops a -0. */
export function snapDelta(delta: Delta, columnWidth: number): { dWeekday: number; dStart: number } {
  return {
    dWeekday: columnWidth > 0 ? Math.round(delta.x / columnWidth) || 0 : 0,
    dStart: (Math.round(delta.y / ROW_HEIGHT) || 0) * SLOT,
  }
}

/**
 * Whether the rows a released drag waits for have come back. A move waits for
 * each row at its target. A copy leaves the originals where they were, so it
 * waits for a new row of the same activity at each target instead.
 */
export function landed(shift: DragShift, instances: readonly Instance[]): boolean {
  const settling = shift.settling
  if (!settling) return false
  const live = instances.filter((i) => i.deletedAt === null)
  const originals = new Set(shift.ids)
  return Object.entries(settling).every(([id, at]) => {
    const row = live.find((i) => i.id === id)
    if (!shift.copy) return row === undefined || (row.weekday === at.weekday && row.startMin === at.startMin)
    if (!row) return true
    return live.some((i) => !originals.has(i.id) && i.templateId === row.templateId
      && i.weekday === at.weekday && i.startMin === at.startMin)
  })
}
