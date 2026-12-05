import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Instance } from '@/domain/types'
import { isStandIn } from '@/ui/grid/DayColumn'
import { canAnimate } from './gate'
import { EASE, MS } from './spring'

/**
 * Blocks glide on the board (FLIP): when a session's day, time, length or
 * lane changes, its block starts drawn where it was and slides to where it
 * is. New blocks fade in, or glide out of the block they were copied from;
 * removed blocks leave a fading copy behind.
 *
 * Where each block was is read during render, before React commits the new
 * DOM, and where it is now in a layout effect, before the browser paints.
 */

type Seen = {
  key: string
  rect: DOMRect
  dragging: boolean
  /** Its own release settles it (InstanceBlock), so the board leaves it be. */
  resizing: boolean
}

type Snapshot = {
  seen: Map<string, Seen>
  leaving: { id: string; clone: HTMLElement; parent: Element }[]
}

/** Copies whose new blocks may glide out of their source, for a short while. */
let origins: { ids: Set<string>; until: number } | null = null
const ORIGIN_WINDOW_MS = 1000

/** The next new blocks matching one of these (template and start) glide out of it. */
export function noteOrigins(sourceIds: string[]): void {
  origins = { ids: new Set(sourceIds), until: performance.now() + ORIGIN_WINDOW_MS }
}

const blocksIn = (root: Element) => root.querySelectorAll<HTMLElement>('[data-instance-id]')
const weekdayOf = (el: Element) => el.closest<HTMLElement>('.day-column[data-weekday]')?.dataset.weekday ?? ''

/**
 * What only a change to the session itself moves: its day and its inline
 * geometry. Window resizes and column widths change the rects, not this.
 */
function keyOf(el: HTMLElement): string {
  const s = el.style
  return [weekdayOf(el), s.top, s.height, s.left, s.width, el.hasAttribute('data-dragging')].join('|')
}

const busy = (el: HTMLElement) => el.hasAttribute('data-dragging') || el.hasAttribute('data-resizing')

function take(root: HTMLElement, keep: Set<string>): Snapshot {
  const seen = new Map<string, Seen>()
  const leaving: Snapshot['leaving'] = []
  for (const el of blocksIn(root)) {
    const id = el.dataset.instanceId!
    seen.set(id, {
      key: keyOf(el), rect: el.getBoundingClientRect(),
      dragging: el.hasAttribute('data-dragging'), resizing: el.hasAttribute('data-resizing'),
    })
    if (!keep.has(id) && el.parentElement) {
      leaving.push({ id, clone: el.cloneNode(true) as HTMLElement, parent: el.parentElement })
    }
  }
  return { seen, leaving }
}

const moved = (a: DOMRect, b: DOMRect) =>
  Math.abs(a.left - b.left) >= 0.5 || Math.abs(a.top - b.top) >= 0.5
  || Math.abs(a.right - b.right) >= 0.5 || Math.abs(a.bottom - b.bottom) >= 0.5

function glide(el: HTMLElement, first: DOMRect, settling: boolean) {
  // Whatever it runs (a glide, an arrival, a resize's own settle), `first` is
  // already where it was drawn: one animation takes it on from there.
  el.getAnimations().forEach((a) => a.cancel())
  const last = el.getBoundingClientRect()
  if (!moved(first, last)) return
  el.animate([
    { transform: `translate(${first.left - last.left}px, ${first.top - last.top}px)`, width: `${first.width}px`, height: `${first.height}px` },
    { transform: 'none', width: `${last.width}px`, height: `${last.height}px` },
  ], { duration: settling ? MS.settle : MS.board, easing: EASE, id: 'glide' })
}

/** The noted source a new block was copied from: same template and start, nearest day. */
function sourceFor(made: Instance, before: Map<string, Instance>): Instance | null {
  if (!origins || performance.now() > origins.until) return null
  let best: Instance | null = null
  for (const id of origins.ids) {
    const src = before.get(id)
    if (!src || src.templateId !== made.templateId || src.startMin !== made.startMin) continue
    if (!best || Math.abs(src.weekday - made.weekday) < Math.abs(best.weekday - made.weekday)) best = src
  }
  return best
}

function arrive(el: HTMLElement, from: DOMRect | null) {
  if (from) {
    const last = el.getBoundingClientRect()
    el.animate([
      { transform: `translate(${from.left - last.left}px, ${from.top - last.top}px)`, opacity: 0.5 },
      { transform: 'none', opacity: 1 },
    ], { duration: MS.board, easing: EASE })
    return
  }
  el.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: MS.enter, easing: EASE })
}

function leave({ clone, parent }: Snapshot['leaving'][number]) {
  // A picture of the block, not the block: nothing can find, focus or press it.
  for (const attr of ['data-instance-id', 'data-testid', 'role', 'tabindex']) clone.removeAttribute(attr)
  clone.setAttribute('inert', '')
  clone.setAttribute('aria-hidden', 'true')
  clone.style.pointerEvents = 'none'
  parent.append(clone)
  const anim = clone.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.9)' }],
    { duration: MS.exit, easing: 'ease-in', fill: 'forwards' },
  )
  anim.onfinish = () => clone.remove()
  anim.oncancel = () => clone.remove()
}

export function useBoardGlide(
  grid: RefObject<HTMLElement | null>,
  instances: readonly Instance[],
  routineId: string,
): void {
  const last = useRef<{ instances: readonly Instance[]; routineId: string }>({ instances, routineId })

  // During render: the DOM still shows the previous commit. Only when the rows
  // changed: a render for anything else (the selection, the clock) moves no
  // block, and reading every block's box would force a layout for nothing.
  const rowsChanged = instances !== last.current.instances || routineId !== last.current.routineId
  const snapshot = rowsChanged && grid.current && canAnimate()
    ? take(grid.current, new Set(instances.map((i) => i.id)))
    : null

  useLayoutEffect(() => {
    const before = last.current
    last.current = { instances, routineId }
    const root = grid.current
    // Nothing on the board before means the week is loading in, not that
    // every block was just made: it appears as it is. So does a routine
    // switch, including the commit after it: the live query keeps the old
    // routine's rows for one commit after the id changes.
    if (!snapshot || !root || before.routineId !== routineId || before.instances.length === 0
      || before.instances.some((i) => i.routineId !== routineId)) return

    const beforeById = new Map(before.instances.map((i) => [i.id, i]))
    const byId = new Map(instances.map((i) => [i.id, i]))
    // An Option-drag's stand-in, leaving as the real copy lands where it is:
    // the copy takes over from the stand-in's place, and nothing fades.
    const standIns = snapshot.leaving.filter((l) => isStandIn(l.id)).map((l) => l.id)
    const handedOver = new Set<string>()
    const standInFor = (made: Instance) => standIns.find((sid) => {
      const s = beforeById.get(sid)
      return s && !handedOver.has(sid) && s.templateId === made.templateId
        && s.weekday === made.weekday && s.startMin === made.startMin
    })
    for (const el of blocksIn(root)) {
      if (busy(el)) {
        // Picked up mid-glide: a running transform would hold it off the
        // pointer's offset until the glide ended, then jump.
        el.getAnimations().forEach((a) => a.cancel())
        continue
      }
      const id = el.dataset.instanceId!
      const prev = snapshot.seen.get(id)
      if (prev) {
        if (!prev.resizing && prev.key !== keyOf(el)) glide(el, prev.rect, prev.dragging)
        continue
      }
      const made = byId.get(id)
      const standIn = made && standInFor(made)
      if (standIn) {
        handedOver.add(standIn)
        glide(el, snapshot.seen.get(standIn)!.rect, true)
        continue
      }
      const src = made && sourceFor(made, beforeById)
      arrive(el, src ? snapshot.seen.get(src.id)?.rect ?? null : null)
    }
    snapshot.leaving.filter((l) => !handedOver.has(l.id)).forEach(leave)
  })
}
