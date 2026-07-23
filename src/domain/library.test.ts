import { describe, expect, it } from 'vitest'
import { byOrder, sortByUsage } from './library'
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
    customDuration: false, pinned: false,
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

describe('byOrder', () => {
  it('sorts by sortIndex ascending', () => {
    const list = [template('t1', 'A', 2), template('t2', 'B', 0), template('t3', 'C', 1)]
    expect(byOrder(list).map((t) => t.id)).toEqual(['t2', 't3', 't1'])
  })
})
