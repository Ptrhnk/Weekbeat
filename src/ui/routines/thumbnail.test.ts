import { describe, expect, it } from 'vitest'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { thumbnailBlocks, thumbnailSpan } from './thumbnail'

function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    name: 'Default',
    timezone: 'Europe/Prague',
    dayStart: 480 as Min,   // 08:00
    dayEnd: 1200 as Min,    // 20:00
    dayOverrides: {},
    suggesterMode: 'tap-slot',
    iconStyle: 'mono',
    publicToken: 'tok',
    isActive: true,
    updatedAt: 0,
    deletedAt: null,
    dirty: false,
    ...patch,
  }
}

function template(id: string, color: string): Template {
  return {
    id,
    name: id,
    icon: 'dot',
    color,
    defaultDurationMin: 30,
    archived: false,
    sortIndex: 0,
    updatedAt: 0,
    deletedAt: null,
    dirty: false,
  }
}

let seq = 0
function instance(weekday: Weekday, startMin: number, durationMin: number, templateId = 't1'): Instance {
  return {
    id: `i${seq++}`,
    routineId: 'r1',
    templateId,
    weekday,
    startMin: startMin as Min,
    durationMin,
    customDuration: false,
    pinned: false,
    updatedAt: 0,
    deletedAt: null,
    dirty: false,
  }
}

const templates = new Map([['t1', template('t1', '#f43f5e')], ['t2', template('t2', '#38bdf8')]])

describe('thumbnailSpan', () => {
  it('spans the routine day when no weekday overrides it', () => {
    expect(thumbnailSpan(routine())).toEqual({ start: 480, end: 1200 })
  })

  it('widens to the union of every weekday, so all seven columns share one scale', () => {
    const r = routine({ dayOverrides: { 0: { start: 360 as Min }, 6: { end: 1380 as Min } } })
    expect(thumbnailSpan(r)).toEqual({ start: 360, end: 1380 })
  })
})

describe('thumbnailBlocks', () => {
  it('places a block as a percentage of the span, so the tile scales to any size', () => {
    // Span is 08:00–20:00 = 720 min. An instance at 14:00 for 60 min sits half
    // way down and is one twelfth tall.
    const blocks = thumbnailBlocks(routine(), [instance(2, 840, 60)], templates)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({
      weekday: 2,
      topPct: 50,
      color: '#f43f5e',
      leftPct: 0,
      widthPct: 100,
    })
    expect(blocks[0]!.heightPct).toBeCloseTo(100 / 12)
  })

  it('splits overlapping instances into side-by-side lanes, like the real grid', () => {
    const blocks = thumbnailBlocks(
      routine(),
      [instance(0, 600, 120), instance(0, 630, 60, 't2')],
      templates,
    )
    expect(blocks.map((b) => [b.leftPct, b.widthPct])).toEqual([[0, 50], [50, 50]])
  })

  it('lays each weekday out independently', () => {
    const blocks = thumbnailBlocks(
      routine(),
      [instance(0, 600, 60), instance(3, 600, 60)],
      templates,
    )
    // Same time on different days never shares a lane cluster.
    expect(blocks.every((b) => b.widthPct === 100)).toBe(true)
    expect(blocks.map((b) => b.weekday).sort()).toEqual([0, 3])
  })

  it('drops instances whose template is gone, rather than drawing a colourless block', () => {
    const blocks = thumbnailBlocks(routine(), [instance(1, 600, 60, 'missing')], templates)
    expect(blocks).toEqual([])
  })

  it('clamps a block that would run past the bottom of the span', () => {
    // A per-day override can leave an instance longer than the shared span's
    // tail; the block must stop at the frame instead of overflowing the tile.
    const blocks = thumbnailBlocks(routine(), [instance(4, 1140, 120)], templates)
    expect(blocks[0]!.topPct + blocks[0]!.heightPct).toBeCloseTo(100)
  })

  it('returns nothing for a routine with no instances', () => {
    expect(thumbnailBlocks(routine(), [], templates)).toEqual([])
  })
})
