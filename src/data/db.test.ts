import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import type { Min, Weekday } from '@/domain/types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('db', () => {
  it('exposes the three tables', () => {
    expect(db.templates).toBeDefined()
    expect(db.routines).toBeDefined()
    expect(db.instances).toBeDefined()
  })

  it('round-trips a template', async () => {
    await db.templates.add({
      id: 't1', name: 'Piano', icon: '🎹', color: '#EC4899',
      defaultDurationMin: 60, archived: false, sortIndex: 0,
      updatedAt: 1, deletedAt: null, dirty: true,
    })
    const found = await db.templates.get('t1')
    expect(found?.name).toBe('Piano')
  })

  it('queries instances by routine and weekday through the compound index', async () => {
    const base = {
      routineId: 'r1', templateId: 't1', startMin: 600 as Min, durationMin: 60,
      customDuration: false, pinned: false,
      updatedAt: 1, deletedAt: null, dirty: true,
    }
    await db.instances.bulkAdd([
      { ...base, id: 'a', weekday: 0 as Weekday },
      { ...base, id: 'b', weekday: 1 as Weekday },
    ])
    const monday = await db.instances.where('[routineId+weekday]').equals(['r1', 0]).toArray()
    expect(monday.map((i) => i.id)).toEqual(['a'])
  })
})
