import type { Instance } from './types'

/**
 * The instances inside the bounding box between an anchor and a target — the
 * shift-click range. The box spans the weekday range and the start-time range of
 * the two, so it selects the row (across days), the column (across times), or the
 * rectangle in between. With no anchor, just the target.
 */
/**
 * The palette runs top to bottom, so a shift-range is the slice between the two
 * cards in the order shown — `ordered` must already be in palette order.
 */
export function templatesInRange(
  ordered: { id: string }[],
  anchorId: string | null,
  targetId: string,
): string[] {
  const target = ordered.findIndex((t) => t.id === targetId)
  if (target === -1) return []
  const anchor = anchorId ? ordered.findIndex((t) => t.id === anchorId) : -1
  if (anchor === -1) return [targetId]

  const [from, to] = anchor <= target ? [anchor, target] : [target, anchor]
  return ordered.slice(from, to + 1).map((t) => t.id)
}

export function instancesInRange(
  instances: Instance[],
  anchorId: string | null,
  targetId: string,
): string[] {
  const target = instances.find((i) => i.id === targetId)
  if (!target) return []
  const anchor = anchorId ? instances.find((i) => i.id === anchorId) : undefined
  if (!anchor) return [targetId]

  const wMin = Math.min(anchor.weekday, target.weekday)
  const wMax = Math.max(anchor.weekday, target.weekday)
  const sMin = Math.min(anchor.startMin, target.startMin)
  const sMax = Math.max(anchor.startMin, target.startMin)

  return instances
    .filter((i) => i.weekday >= wMin && i.weekday <= wMax && i.startMin >= sMin && i.startMin <= sMax)
    .map((i) => i.id)
}
