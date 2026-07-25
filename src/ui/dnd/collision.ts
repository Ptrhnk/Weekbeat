export type Rectish = { top: number; left: number; right: number; bottom?: number; width?: number; height?: number }
export type Droppableish = { id: string | number; rect: Rectish }
export type ActiveTop = { top: number; left: number; right: number }

/**
 * Choose the droppable under the dragged block's horizontal centre whose TOP
 * edge is nearest the block's top edge.
 *
 * The landing slot follows the block's own geometry rather than the cursor, so
 * the drop indicator is stable and the instance lands where the indicator shows.
 *
 * Horizontally it is the centre that decides, not mere overlap: a block is a
 * full column wide, so it always straddles two columns while being dragged, and
 * choosing any column it touched handed the drop to the left-hand one until the
 * block had cleared a whole column's width. Nudging sideways felt like it
 * lagged half a column behind the pointer.
 */
export function nearestByTop(droppables: Droppableish[], active: ActiveTop): string | null {
  const centerX = (active.left + active.right) / 2

  let best: { id: string; dx: number; dy: number } | null = null
  for (const d of droppables) {
    // 0 while the centre is inside this droppable; otherwise how far outside it
    // sits, so a drag past the last column still lands somewhere sensible.
    const dx = centerX < d.rect.left ? d.rect.left - centerX
      : centerX > d.rect.right ? centerX - d.rect.right
        : 0
    const dy = Math.abs(d.rect.top - active.top)
    if (!best || dx < best.dx || (dx === best.dx && dy < best.dy)) {
      best = { id: String(d.id), dx, dy }
    }
  }
  return best ? best.id : null
}
