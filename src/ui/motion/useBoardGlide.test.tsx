import { render, screen } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { DragShift } from '@/app/store'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { flushPromises, motionHarness } from './motionHarness'
import { EASE } from './spring'
import { noteOrigins } from './useBoardGlide'

/**
 * jsdom lays nothing out, so a block's box is read back from its inline
 * geometry: `top` and `height` as they are, `left` as weekday · 100 plus its
 * lane percentage, `width` as the percentage. `__visual` stands for a running
 * transform: where the block is drawn right now.
 */
type Visual = { left: number; top: number; width: number; height: number }
let columnWidth = 100
let rectReads = 0
const realRect = HTMLElement.prototype.getBoundingClientRect

function stubRects() {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement & { __visual?: Visual }) {
    rectReads++
    // A transform is drawn only while its animation runs; cancelling drops it.
    const v = this.__visual && this.getAnimations().length > 0 ? this.__visual : (() => {
      const weekday = Number(this.closest<HTMLElement>('.day-column')?.dataset.weekday ?? 0)
      return {
        left: weekday * columnWidth + parseFloat(this.style.left || '0'),
        top: parseFloat(this.style.top || '0'),
        width: parseFloat(this.style.width || '0') * (columnWidth / 100),
        height: parseFloat(this.style.height || '0'),
      }
    })()
    return { ...v, x: v.left, y: v.top, right: v.left + v.width, bottom: v.top + v.height, toJSON: () => v } as DOMRect
  }
}

let routine: Routine
let templates: Template[]
let instances: Instance[]
let harness: ReturnType<typeof motionHarness>

const brusle = () => {
  const t = templates.find((x) => x.name === 'Brusle')!
  return instances.find((i) => i.templateId === t.id)!
}
const block = (id: string) => screen.getByTestId(`instance-${id}`)
const on = (id: string) => harness.animations.filter((a) => a.target.getAttribute('data-instance-id') === id)

function grid(list: Instance[], routineId = routine.id, dragShift: DragShift | null = null) {
  return <WeekGrid routine={{ ...routine, id: routineId }} templates={templates} instances={list} dragShift={dragShift} />
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
  templates = await db.templates.toArray()
  instances = await db.instances.toArray()
  columnWidth = 100
  harness = motionHarness()
  stubRects()
})

afterEach(() => {
  harness.restore()
  HTMLElement.prototype.getBoundingClientRect = realRect
  vi.unstubAllGlobals()
})

describe('useBoardGlide', () => {
  it('a move glides from where the block was', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances.map((i) => (i.id === b.id ? { ...i, startMin: (i.startMin + 30) as Min } : i))))
    const glides = on(b.id)
    expect(glides).toHaveLength(1)
    expect(glides[0]!.keyframes[0]!.transform).toBe('translate(0px, -32px)')
    expect(glides[0]!.options).toMatchObject({ duration: 200, easing: EASE, id: 'glide' })
  })

  it('a move to another day glides across', () => {
    const b = brusle()
    const to = (b.weekday === 6 ? 5 : b.weekday + 1) as Weekday
    const { rerender } = render(grid(instances))
    rerender(grid(instances.map((i) => (i.id === b.id ? { ...i, weekday: to } : i))))
    expect(on(b.id)[0]!.keyframes[0]!.transform).toBe(`translate(${(b.weekday - to) * 100}px, 0px)`)
  })

  it('a second move mid-glide starts from where the block is now', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    const moved = instances.map((i) => (i.id === b.id ? { ...i, startMin: (i.startMin + 30) as Min } : i))
    rerender(grid(moved))
    const first = on(b.id)[0]!
    // Halfway through its glide, it is drawn 16 px above its new place.
    const el = block(b.id) as HTMLElement & { __visual?: Visual }
    const now = el.getBoundingClientRect()
    el.__visual = { left: now.left, top: now.top - 16, width: now.width, height: now.height }
    rerender(grid(moved.map((i) => (i.id === b.id ? { ...i, startMin: (i.startMin + 30) as Min } : i))))
    expect(first.cancel).toHaveBeenCalled()
    const second = on(b.id)[1]!
    delete el.__visual
    expect(second.keyframes[0]!.transform).toBe('translate(0px, -48px)')
  })

  it('a re-render that changes no rows reads no layout', () => {
    const { rerender } = render(grid(instances))
    rectReads = 0
    // Same rows, something else changed (here, the selection).
    rerender(<WeekGrid routine={routine} templates={templates} instances={instances} dragShift={null} selection={[brusle().id]} />)
    expect(rectReads).toBe(0)
  })

  it('a block the board glides loses any animation it was running', () => {
    // Say a resize's own settle, still running when its write is refused.
    const b = brusle()
    const { rerender } = render(grid(instances))
    const settle = block(b.id).animate([{ top: '0px' }, { top: '10px' }], { duration: 160 }) as unknown as { cancel: ReturnType<typeof vi.fn> }
    rerender(grid(instances.map((i) => (i.id === b.id ? { ...i, startMin: (i.startMin + 30) as Min } : i))))
    expect(settle.cancel).toHaveBeenCalled()
  })

  it('a re-render with the same geometry animates nothing', () => {
    const { rerender } = render(grid(instances))
    rerender(grid(instances.map((i) => ({ ...i }))))
    expect(harness.animate).not.toHaveBeenCalled()
  })

  it('layout changes alone animate nothing', () => {
    // The columns widen in the same commit (say the activity column closes):
    // the rects change between the snapshot and the effect, the sessions do not.
    function Widen({ on }: { on: boolean }) {
      useLayoutEffect(() => { if (on) columnWidth = 140 })
      return null
    }
    const { rerender } = render(<><Widen on={false} />{grid(instances)}</>)
    rerender(<><Widen on />{grid(instances.map((i) => ({ ...i })))}</>)
    expect(harness.animate).not.toHaveBeenCalled()
  })

  it('a block let go after a resize is left to settle itself', () => {
    // As InstanceBlock does on release: resizing in the snapshot, not after.
    function Release({ id }: { id: string | null }) {
      useLayoutEffect(() => { if (id) screen.getByTestId(`instance-${id}`).removeAttribute('data-resizing') })
      return null
    }
    const b = brusle()
    const { rerender } = render(<><Release id={null} />{grid(instances)}</>)
    block(b.id).setAttribute('data-resizing', '')
    rerender(<><Release id={b.id} />{grid(instances.map((i) => (i.id === b.id ? { ...i, durationMin: i.durationMin + 30 } : i)))}</>)
    expect(on(b.id)).toHaveLength(0)
  })

  it('a routine switch animates nothing', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances.filter((i) => i.id !== b.id).map((i) => ({ ...i, startMin: (i.startMin + 30) as Min })), 'other'))
    expect(harness.animate).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.instance-block[inert]')).toHaveLength(0)
  })

  it('a routine switch whose rows arrive a commit later animates nothing', () => {
    // App's live query keeps the old routine's rows for one commit after the
    // id changes, then delivers the new routine's.
    const { rerender } = render(grid(instances))
    rerender(grid(instances, 'other'))
    const others = instances.slice(1).map((i) => ({ ...i, id: `o-${i.id}`, routineId: 'other', startMin: (i.startMin + 30) as Min }))
    rerender(grid(others, 'other'))
    expect(harness.animate).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.instance-block[inert]')).toHaveLength(0)
  })

  it('a new block fades in from 90%', () => {
    const b = brusle()
    const { rerender } = render(grid(instances.filter((i) => i.id !== b.id)))
    rerender(grid(instances))
    const enter = on(b.id)
    expect(enter).toHaveLength(1)
    expect(enter[0]!.keyframes).toEqual([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }])
    expect(enter[0]!.options.duration).toBe(180)
  })

  it('the week loading in does not fade every block in', () => {
    const { rerender } = render(grid([]))
    rerender(grid(instances))
    expect(harness.animate).not.toHaveBeenCalled()
  })

  it('a copy glides out of its source', () => {
    const b = brusle()
    const to = (b.weekday === 6 ? 5 : b.weekday + 1) as Weekday
    const copy: Instance = { ...b, id: 'copy-1', weekday: to }
    const { rerender } = render(grid(instances))
    noteOrigins([b.id])
    rerender(grid([...instances, copy]))
    const enter = on('copy-1')
    expect(enter).toHaveLength(1)
    expect(enter[0]!.keyframes[0]).toEqual({ transform: `translate(${(b.weekday - to) * 100}px, 0px)`, opacity: 0.5 })
    expect(enter[0]!.options.duration).toBe(200)
  })

  it('a removed block leaves as a fading copy', async () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances.filter((i) => i.id !== b.id)))
    expect(screen.queryByTestId(`instance-${b.id}`)).toBeNull()
    const ghosts = document.querySelectorAll<HTMLElement>('.instance-block[inert]')
    expect(ghosts).toHaveLength(1)
    const ghost = ghosts[0]!
    expect(ghost).not.toHaveAttribute('data-instance-id')
    expect(ghost).toHaveAttribute('aria-hidden', 'true')
    const exit = harness.animations.find((a) => a.target === ghost)!
    expect(exit.keyframes[1]).toEqual({ opacity: 0, transform: 'scale(0.9)' })
    expect(exit.options).toMatchObject({ duration: 160, easing: 'ease-in' })
    exit.end()
    await flushPromises()
    expect(ghost.isConnected).toBe(false)
  })

  it('reduced motion animates nothing', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances.map((i) => (i.id === b.id ? { ...i, startMin: (i.startMin + 30) as Min } : i)).filter((i) => i.id !== instances[0]!.id)))
    expect(harness.animate).not.toHaveBeenCalled()
  })
})

describe('useBoardGlide and drags', () => {
  // Brusle sits on Sunday; each drag carries it one day back, to Saturday.
  const drag = (b: Instance, more: Partial<DragShift> = {}): DragShift => ({ ids: [b.id], dWeekday: -1, dStart: 0, ...more })
  const target = (b: Instance) => ({ [b.id]: { weekday: 5, startMin: b.startMin } })

  it('a dragged block is left to the pointer, then settles in 160 ms', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances, routine.id, drag(b)))
    expect(harness.animate).not.toHaveBeenCalled()
    rerender(grid(instances, routine.id, drag(b, { settling: target(b) })))
    const settle = on(b.id)
    expect(settle).toHaveLength(1)
    expect(settle[0]!.options).toMatchObject({ duration: 160, id: 'glide' })
  })

  it('picking a block up mid-glide stops the glide, so it follows the pointer', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    const moved = instances.map((i) => (i.id === b.id ? { ...i, startMin: (i.startMin + 30) as Min } : i))
    rerender(grid(moved))
    const glide = on(b.id)[0]!
    rerender(grid(moved, routine.id, drag(b)))
    expect(glide.cancel).toHaveBeenCalled()
  })

  it('a refused drop glides home', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances, routine.id, drag(b)))
    rerender(grid(instances, routine.id, drag(b, { settling: target(b) })))
    rerender(grid(instances, routine.id, null))
    const home = on(b.id)
    expect(home).toHaveLength(2)
    expect(home[1]!.options).toMatchObject({ duration: 200, id: 'glide' })
    expect(home[1]!.keyframes[0]!.transform).toBe('translate(-100px, 0px)')
  })

  it('a copy stand-in hands over to the real copy without a fade', () => {
    const b = brusle()
    const copy: Instance = { ...b, id: 'copy-real', weekday: 5 }
    const { rerender } = render(grid(instances))
    rerender(grid(instances, routine.id, drag(b, { copy: true })))
    rerender(grid(instances, routine.id, drag(b, { copy: true, settling: target(b) })))
    rerender(grid([...instances, copy], routine.id, null))
    expect(document.querySelectorAll('.instance-block[inert]')).toHaveLength(0)
    expect(on('copy-real')).toHaveLength(0)
    expect(on(b.id)).toHaveLength(0)
  })

  it('the copy arriving before the drag clears takes over from the stand-in', () => {
    // As in App: the live query delivers the copy while the drop still settles;
    // the shift is cleared a commit later.
    const b = brusle()
    const copy: Instance = { ...b, id: 'copy-real', weekday: 5 }
    const known = instances.map((i) => i.id)
    const { rerender } = render(grid(instances))
    rerender(grid(instances, routine.id, drag(b, { copy: true })))
    rerender(grid(instances, routine.id, drag(b, { copy: true, known, settling: target(b) })))
    rerender(grid([...instances, copy], routine.id, drag(b, { copy: true, known, settling: target(b) })))
    rerender(grid([...instances, copy], routine.id, null))
    expect(document.querySelectorAll('.instance-block[inert]')).toHaveLength(0)
    expect(on('copy-real')).toHaveLength(0)
  })

  it('a refused copy fades its stand-in out', () => {
    const b = brusle()
    const { rerender } = render(grid(instances))
    rerender(grid(instances, routine.id, drag(b, { copy: true })))
    rerender(grid(instances, routine.id, drag(b, { copy: true, settling: target(b) })))
    rerender(grid(instances, routine.id, null))
    expect(document.querySelectorAll('.instance-block[inert]')).toHaveLength(1)
  })
})
