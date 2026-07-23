import { SLOT } from '@/domain/time'
import type { Min } from '@/domain/types'

/** Pixel height of one 30-minute slot. */
export const ROW_HEIGHT = 28

export type Bounds = { start: Min; end: Min }

export function slotStarts(bounds: Bounds): Min[] {
  const starts: Min[] = []
  for (let t = bounds.start; t + SLOT <= bounds.end; t += SLOT) starts.push(t as Min)
  return starts
}

export function topFor(bounds: Bounds, startMin: Min): number {
  return ((startMin - bounds.start) / SLOT) * ROW_HEIGHT
}

export function heightFor(durationMin: number): number {
  return (durationMin / SLOT) * ROW_HEIGHT
}

/** Convert a pixel offset within a day column to the slot start containing it. */
export function startFromOffset(bounds: Bounds, offsetY: number): Min {
  const slots = slotStarts(bounds)
  if (slots.length === 0) return bounds.start
  const index = Math.floor(offsetY / ROW_HEIGHT)
  const clamped = Math.min(Math.max(index, 0), slots.length - 1)
  return slots[clamped]!
}
