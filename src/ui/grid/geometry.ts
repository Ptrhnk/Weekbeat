import { SLOT } from '@/domain/time'
import type { Min } from '@/domain/types'

/**
 * Pixel height of one 30-minute slot. `WeekGrid` publishes this as the
 * `--row-height` custom property and the stylesheet reads it from there — the
 * slot boxes and the time gutter must be exactly this tall or the absolutely
 * positioned blocks drift away from the rows they name.
 */
export const ROW_HEIGHT = 32

export type Bounds = { start: Min; end: Min }

export function slotStarts(bounds: Bounds): Min[] {
  const starts: Min[] = []
  // `t` is annotated `number`, not left to infer `Min`: adding to a branded type
  // widens the result back to `number`, so `t += SLOT` would fail to assign into
  // a `Min`-typed variable. Arithmetic stays unbranded and casts at the boundary,
  // exactly as `time.ts`'s `add` does.
  for (let t: number = bounds.start; t + SLOT <= bounds.end; t += SLOT) starts.push(t as Min)
  return starts
}

/**
 * Which half of the alternating zebra band a slot falls in. The time gutter and
 * the day columns both ask this: computing it twice is how the stripes end up a
 * row out of phase across the seam.
 */
export function isOddSlot(startMin: number): boolean {
  return Math.floor(startMin / SLOT) % 2 === 1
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

/** New duration for a resize drag of `deltaY` pixels, snapped and floored at one slot. */
export function durationFromDelta(originalDurationMin: number, deltaY: number): number {
  const slots = Math.round(deltaY / ROW_HEIGHT)
  return Math.max(SLOT, originalDurationMin + slots * SLOT)
}

type Shape = { startMin: number; durationMin: number }

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

/**
 * A resize in progress: the dragged edge follows the pointer to the pixel,
 * held between one slot and the grid's edge, while `preview` is the shape it
 * snaps to on release. The top edge holds the end where it is.
 */
export function freeResize(
  edge: 'top' | 'bottom', start: Shape, dy: number, bounds: Bounds,
): { top: number; height: number; preview: Shape } {
  const top = topFor(bounds, start.startMin as Min)
  const bottom = top + heightFor(start.durationMin)
  if (edge === 'bottom') {
    return {
      top,
      height: clamp(bottom - top + dy, ROW_HEIGHT, topFor(bounds, bounds.end) - top),
      preview: { startMin: start.startMin, durationMin: durationFromDelta(start.durationMin, dy) },
    }
  }
  const end = start.startMin + start.durationMin
  const slots = Math.round(dy / ROW_HEIGHT)
  const startMin = Math.min(Math.max(bounds.start, start.startMin + slots * SLOT), end - SLOT)
  const liveTop = clamp(top + dy, topFor(bounds, bounds.start), bottom - ROW_HEIGHT)
  return { top: liveTop, height: bottom - liveTop, preview: { startMin, durationMin: end - startMin } }
}
