import { describe, expect, it } from 'vitest'
import { byOrder, rankForSlot, sortByUsage, pickColors } from './library'
import type { Instance, Min, Template, Weekday } from './types'

function template(id: string, name: string, sortIndex = 0): Template {
  return {
    id, name, icon: '🎹', color: '#000', defaultDurationMin: 60,
    archived: false, sortIndex, updatedAt: 0, deletedAt: null, dirty: false,
  }
}

function instance(id: string, templateId: string): Instance {
  return {
    id, routineId: 'r1', templateId, weekday: 0 as Weekday,
    startMin: 600 as Min, durationMin: 60,
    customDuration: false,
    updatedAt: 0, deletedAt: null, dirty: false,
  }
}

describe('sortByUsage', () => {
  const templates = [template('t1', 'Alpha'), template('t2', 'Beta'), template('t3', 'Gamma')]

  it('orders by instance count in the current routine, descending', () => {
    const instances = [instance('a', 't2'), instance('b', 't2'), instance('c', 't3')]
    expect(sortByUsage(templates, instances).map((t) => t.id)).toEqual(['t2', 't3', 't1'])
  })

  it('breaks ties alphabetically', () => {
    expect(sortByUsage(templates, []).map((t) => t.name)).toEqual(['Alpha', 'Beta', 'Gamma'])
  })

  it('ignores soft-deleted instances', () => {
    const instances = [{ ...instance('a', 't3'), deletedAt: 9 }]
    expect(sortByUsage(templates, instances).map((t) => t.id)).toEqual(['t1', 't2', 't3'])
  })

  it('does not mutate its input', () => {
    const original = [...templates]
    sortByUsage(templates, [instance('a', 't3')])
    expect(templates).toEqual(original)
  })
})

describe('rankForSlot', () => {
  /** An instance of `templateId` placed at a given time of a given day. */
  function at(id: string, templateId: string, startMin: number, weekday = 0): Instance {
    return { ...instance(id, templateId), startMin: startMin as Min, weekday: weekday as Weekday }
  }

  const MONDAY_17 = { weekday: 0 as Weekday, startMin: 1020 as Min }

  it('ranks by how close the activity usually sits to the slot', () => {
    const templates = [template('t1', 'Alpha'), template('t2', 'Beta'), template('t3', 'Gamma')]
    const instances = [
      at('a', 't3', 600), // 07:00 — hours away, says nothing about 17:00
      at('b', 't2', 1080), // 18:00 — an hour off
      at('c', 't1', 1020), // 17:00 — dead on
    ]
    expect(rankForSlot(templates, instances, MONDAY_17).map((t) => t.id)).toEqual(['t1', 't2', 't3'])
  })

  it('counts nothing outside the two-hour window', () => {
    const templates = [template('t1', 'Alpha'), template('t2', 'Beta')]
    // Beta six hours away scores zero, so Alpha's single far-but-in-window
    // placement wins despite Beta being placed more often. At exactly the
    // window's edge the share is already nil, hence 18:30 rather than 19:00.
    const instances = [at('a', 't1', 1110), at('b', 't2', 1380), at('c', 't2', 1380)]
    expect(rankForSlot(templates, instances, MONDAY_17).map((t) => t.id)).toEqual(['t1', 't2'])
  })

  it('prefers the same weekday when the time of day is equally close', () => {
    const templates = [template('t1', 'Alpha'), template('t2', 'Beta')]
    const instances = [at('a', 't2', 1080, 0), at('b', 't1', 1080, 3)]
    expect(rankForSlot(templates, instances, MONDAY_17).map((t) => t.id)).toEqual(['t2', 't1'])
  })

  it('breaks equal affinity on total usage, then alphabetically', () => {
    const templates = [template('t1', 'Alpha'), template('t2', 'Beta'), template('t3', 'Gamma')]
    // All three are far from the slot, so affinity is zero across the board.
    const instances = [at('a', 't3', 480), at('b', 't3', 480)]
    expect(rankForSlot(templates, instances, MONDAY_17).map((t) => t.id)).toEqual(['t3', 't1', 't2'])
  })

  it('falls back to the usage order in a routine with nothing placed yet', () => {
    const templates = [template('t2', 'Beta'), template('t3', 'Gamma'), template('t1', 'Alpha')]
    expect(rankForSlot(templates, [], MONDAY_17)).toEqual(sortByUsage(templates, []))
  })

  it('ignores soft-deleted instances', () => {
    const templates = [template('t1', 'Alpha'), template('t2', 'Beta')]
    const instances = [{ ...at('a', 't2', 1020), deletedAt: 9 }]
    expect(rankForSlot(templates, instances, MONDAY_17).map((t) => t.id)).toEqual(['t1', 't2'])
  })

  it('leaves archived activities out of the list', () => {
    const templates = [template('t1', 'Alpha'), { ...template('t2', 'Beta'), archived: true }]
    expect(rankForSlot(templates, [], MONDAY_17).map((t) => t.id)).toEqual(['t1'])
  })

  it('keeps only the activities whose name contains the query', () => {
    const templates = [template('t1', 'Reading'), template('t2', 'Workout')]
    expect(rankForSlot(templates, [], MONDAY_17, 'read').map((t) => t.id)).toEqual(['t1'])
  })

  it('puts a name that starts with the query above one that merely contains it', () => {
    const templates = [template('t1', 'Bread run'), template('t2', 'Reading')]
    // Bread run has the better affinity, but the prefix match still leads.
    const instances = [at('a', 't1', 1020)]
    expect(rankForSlot(templates, instances, MONDAY_17, 'REA').map((t) => t.id)).toEqual(['t2', 't1'])
  })

  it('does not mutate its input', () => {
    const templates = [template('t1', 'Alpha'), template('t2', 'Beta')]
    const original = [...templates]
    rankForSlot(templates, [at('a', 't2', 1020)], MONDAY_17)
    expect(templates).toEqual(original)
  })
})

describe('byOrder', () => {
  it('sorts by sortIndex ascending', () => {
    const list = [template('t1', 'A', 2), template('t2', 'B', 0), template('t3', 'C', 1)]
    expect(byOrder(list).map((t) => t.id)).toEqual(['t2', 't3', 't1'])
  })
})

describe('pickColors', () => {
  const palette = ['#A', '#B', '#C', '#D']

  it('takes unused colors first, in palette order', () => {
    expect(pickColors(palette, ['#A', '#C'], 2)).toEqual(['#B', '#D'])
  })

  it('then the least used, counting its own picks', () => {
    expect(pickColors(palette, ['#A', '#A', '#B', '#C', '#D'], 5)).toEqual(['#B', '#C', '#D', '#A', '#B'])
  })

  it('matches colors case-insensitively', () => {
    expect(pickColors(palette, ['#a'], 1)).toEqual(['#B'])
  })
})
