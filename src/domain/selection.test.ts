import { describe, expect, it } from 'vitest'
import { instancesInRange, templatesInRange } from './selection'
import type { Instance, Min, Weekday } from './types'

function inst(id: string, weekday: Weekday, startMin: number): Instance {
  return {
    id, routineId: 'r', templateId: 't', weekday, startMin: startMin as Min,
    durationMin: 30, customDuration: false, updatedAt: 1, deletedAt: null, dirty: true,
  }
}

const rows: Instance[] = [
  inst('mon-9', 0, 540), inst('tue-9', 1, 540), inst('wed-9', 2, 540),
  inst('mon-10', 0, 600), inst('tue-10', 1, 600), inst('wed-10', 2, 600),
]

describe('instancesInRange', () => {
  it('returns just the target when there is no anchor', () => {
    expect(instancesInRange(rows, null, 'tue-10')).toEqual(['tue-10'])
  })

  it('selects a row across days at one time', () => {
    const ids = instancesInRange(rows, 'mon-9', 'wed-9')
    expect(new Set(ids)).toEqual(new Set(['mon-9', 'tue-9', 'wed-9']))
  })

  it('selects a column across times on one day', () => {
    const ids = instancesInRange(rows, 'mon-9', 'mon-10')
    expect(new Set(ids)).toEqual(new Set(['mon-9', 'mon-10']))
  })

  it('selects the rectangle in between', () => {
    const ids = instancesInRange(rows, 'mon-9', 'wed-10')
    expect(new Set(ids)).toEqual(new Set(rows.map((i) => i.id)))
  })
})

describe('templatesInRange', () => {
  const ordered = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]

  it('takes the run between the anchor and the target', () => {
    expect(templatesInRange(ordered, 'b', 'd')).toEqual(['b', 'c', 'd'])
  })

  it('works upwards as well as down', () => {
    expect(templatesInRange(ordered, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })

  it('is just the target when there is no anchor', () => {
    expect(templatesInRange(ordered, null, 'c')).toEqual(['c'])
  })

  it('ignores an anchor that is no longer in the palette', () => {
    expect(templatesInRange(ordered, 'archived', 'c')).toEqual(['c'])
  })

  it('returns nothing for a target that is not there', () => {
    expect(templatesInRange(ordered, 'a', 'nope')).toEqual([])
  })
})
