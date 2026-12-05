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
 * The copy an Option-drag made of `original`: a row of the same activity at its
 * target that was not on the board at the drop. A daily routine often already
 * has that activity there, which is why "same activity at the target" alone
 * is not enough.
 */
export function copyOf(shift: DragShift, original: Instance, instances: readonly Instance[]): Instance | undefined {
  const at = shift.settling?.[original.id]
  if (!at) return undefined
  const known = new Set(shift.known ?? shift.ids)
  return instances.find((i) => i.deletedAt === null && !known.has(i.id) && i.templateId === original.templateId
    && i.weekday === at.weekday && i.startMin === at.startMin)
}

/**
 * Whether the rows a released drag waits for have come back. A move waits for
 * each row at its target. A copy leaves the originals where they were, so it
 * waits for each original's copy instead.
 */
export function landed(shift: DragShift, instances: readonly Instance[]): boolean {
  const settling = shift.settling
  if (!settling) return false
  const live = instances.filter((i) => i.deletedAt === null)
  return Object.entries(settling).every(([id, at]) => {
    const row = live.find((i) => i.id === id)
    if (!shift.copy) return row === undefined || (row.weekday === at.weekday && row.startMin === at.startMin)
    return row === undefined || copyOf(shift, row, live) !== undefined
  })
}
