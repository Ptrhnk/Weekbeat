import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import type { Min, Weekday } from '@/domain/types'

const STORES = {
  templates: 'id, updatedAt',
  routines: 'id, updatedAt',
  instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
}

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

  it('stores log entries and audio rows', async () => {
    await db.logEntries.add({
      id: 'e1', templateId: 't1', date: '2026-12-04', text: 'Rushed the opening.',
      recordings: [{ id: 'r1', name: 'Memo', mime: 'audio/mp4', durationSec: 252, sizeBytes: 10 }],
      updatedAt: 1, deletedAt: null, dirty: true,
    })
    await db.audio.add({ id: 'r1', blob: new Blob(['x']), uploaded: false, removed: false })
    expect((await db.logEntries.get('e1'))?.text).toBe('Rushed the opening.')
    expect((await db.audio.get('r1'))?.uploaded).toBe(false)
    expect(await db.logEntries.where('templateId').equals('t1').count()).toBe(1)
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
      customDuration: false,
      updatedAt: 1, deletedAt: null, dirty: true,
    }
    await db.instances.bulkAdd([
      { ...base, id: 'a', weekday: 0 as Weekday },
      { ...base, id: 'b', weekday: 1 as Weekday },
    ])
    const monday = await db.instances.where('[routineId+weekday]').equals(['r1', 0]).toArray()
    expect(monday.map((i) => i.id)).toEqual(['a'])
  })

  it('v4 clears lingering per-day overrides on upgrade', async () => {
    // Rebuild the store at version 3 with a routine that carries an override.
    await db.close()
    await db.delete()
    const old = new Dexie('calendizer')
    old.version(3).stores(STORES)
    await old.open()
    await old.table('routines').add({
      id: 'r1', name: 'X', timezone: 'UTC', dayStart: 480, dayEnd: 1410,
      dayOverrides: { 5: { start: 600 } }, suggesterMode: 'tap-slot', iconStyle: 'color',
      publicToken: 'tok', isActive: true, updatedAt: 1, deletedAt: null, dirty: false,
    })
    old.close()

    // Opening the app db (version 4) runs the upgrade.
    await db.open()
    expect((await db.routines.get('r1'))?.dayOverrides).toEqual({})
  })

  it('v5 seeds createdAt and lastUsedAt from updatedAt, without dirtying the row', async () => {
    await db.close()
    await db.delete()
    const old = new Dexie('calendizer')
    old.version(4).stores(STORES)
    await old.open()
    await old.table('routines').add({
      id: 'r1', name: 'X', timezone: 'UTC', dayStart: 480, dayEnd: 1410,
      dayOverrides: {}, suggesterMode: 'tap-slot', iconStyle: 'color',
      publicToken: 'tok', isActive: true, updatedAt: 4242, deletedAt: null, dirty: false,
    })
    old.close()

    await db.open()
    const migrated = await db.routines.get('r1')
    expect(migrated?.createdAt).toBe(4242)
    expect(migrated?.lastUsedAt).toBe(4242)
    // A derived backfill must not queue every routine for a sync push.
    expect(migrated?.dirty).toBe(false)
    expect(migrated?.updatedAt).toBe(4242)
  })

  it('v8 drops iconStyle, now that there is only one icon set', async () => {
    await db.close()
    await db.delete()
    const old = new Dexie('calendizer')
    old.version(7).stores(STORES)
    await old.open()
    await old.table('routines').add({
      id: 'r1', name: 'X', timezone: 'UTC', dayStart: 480, dayEnd: 1410,
      dayOverrides: {}, suggesterMode: 'tap-slot', iconStyle: 'color', season: 'winter',
      publicToken: 'tok', isActive: true, updatedAt: 9, deletedAt: null, dirty: false,
    })
    // An emoji chosen under the old set: the field goes, the icon stays.
    await old.table('templates').add({
      id: 't1', name: 'Piano', icon: '🎹', color: '#EC4899', defaultDurationMin: 60,
      archived: false, sortIndex: 0, updatedAt: 9, deletedAt: null, dirty: false,
    })
    old.close()

    await db.open()
    const migrated = await db.routines.get('r1')
    expect(migrated).not.toHaveProperty('iconStyle')
    expect(migrated?.dirty).toBe(false)
    expect((await db.templates.get('t1'))?.icon).toBe('🎹')
  })

  it('v6 files existing routines under winter without dirtying them', async () => {
    await db.close()
    await db.delete()
    const old = new Dexie('calendizer')
    old.version(5).stores(STORES)
    await old.open()
    await old.table('routines').add({
      id: 'r1', name: 'X', timezone: 'UTC', dayStart: 480, dayEnd: 1410,
      dayOverrides: {}, suggesterMode: 'tap-slot', iconStyle: 'color',
      publicToken: 'tok', isActive: true, updatedAt: 7, deletedAt: null, dirty: false,
    })
    old.close()

    await db.open()
    const migrated = await db.routines.get('r1')
    expect(migrated?.season).toBe('winter')
    expect(migrated?.dirty).toBe(false)
  })
})
