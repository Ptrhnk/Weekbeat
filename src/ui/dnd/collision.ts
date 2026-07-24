export type Rectish = { top: number; left: number; right: number; bottom?: number; width?: number; height?: number }
export type Droppableish = { id: string | number; rect: Rectish }
export type ActiveTop = { top: number; left: number; right: number }

/**
 * Choose the droppable whose TOP edge is nearest the dragged block's top edge,
 * restricted to droppables that horizontally overlap the block. This makes the
 * landing slot follow the block's top (not the cursor), so the drop indicator is
 * stable and the instance lands where the indicator shows.
 */
export function nearestByTop(droppables: Droppableish[], active: ActiveTop): string | null {
  let best: { id: string; dist: number } | null = null
  for (const d of droppables) {
    const overlapsX = d.rect.left < active.right && d.rect.right > active.left
    if (!overlapsX) continue
    const dist = Math.abs(d.rect.top - active.top)
    if (!best || dist < best.dist) best = { id: String(d.id), dist }
  }
  return best ? best.id : null
}
