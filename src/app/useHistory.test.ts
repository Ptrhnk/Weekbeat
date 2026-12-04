import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import * as log from '@/data/practiceLog'
import * as repo from '@/data/repo'
import { restore, snapshot } from './useHistory'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('history snapshots', () => {
  it('undoing an activity deletion brings its practice log back', async () => {
    const t = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
    await log.addLogEntry(t.id, '2026-12-01', 'Notes')
    const before = await snapshot()
    await repo.deleteTemplate(t.id)
    expect(await log.liveEntries(t.id)).toEqual([])
    await restore(before)
    expect((await log.liveEntries(t.id)).map((e) => e.text)).toEqual(['Notes'])
  })

  it('undo never deletes a log entry added after the snapshot', async () => {
    const t = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
    const before = await snapshot()
    await log.addRecordingAsEntry(t.id, '2026-12-01', new Blob(['abc']), { name: 'M', mime: 'audio/mp4', durationSec: 1 })
    await restore(before)
    expect(await log.liveEntries(t.id)).toHaveLength(1)
  })

  it('a log entry put back by undo is marked to sync', async () => {
    const t = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
    const entry = await log.addLogEntry(t.id, '2026-12-01', 'Notes')
    await db.logEntries.update(entry.id, { dirty: false })
    const before = await snapshot()
    await log.updateLogEntry(entry.id, { text: 'Changed' })
    await db.logEntries.update(entry.id, { dirty: false })
    await restore(before)
    const row = (await db.logEntries.get(entry.id))!
    expect(row.text).toBe('Notes')
    expect(row.dirty).toBe(true)
  })

  it('undoing a repeat soft-deletes the copies, so a sync pull cannot bring them back', async () => {
    const routine = await repo.createRoutine({ name: 'Week', timezone: 'Europe/Prague' })
    const t = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
    const source = await repo.addInstance({ routineId: routine.id, templateId: t.id, weekday: 0, startMin: 600 as never })
    await synced()
    const before = await snapshot()
    await repo.repeatDaily(source.id)
    await synced() // the copies reached the server
    await restore(before)
    const copies = (await db.instances.toArray()).filter((i) => i.id !== source.id)
    expect(copies.length).toBeGreaterThan(0)
    for (const c of copies) expect(c).toMatchObject({ dirty: true })
    for (const c of copies) expect(c.deletedAt).not.toBeNull()
    // The untouched original is not rewritten.
    expect((await db.instances.get(source.id))!.dirty).toBe(false)
  })

  it('a row put back by undo carries a fresh stamp, so it wins over the synced edit', async () => {
    const routine = await repo.createRoutine({ name: 'Week', timezone: 'Europe/Prague' })
    const t = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
    const inst = await repo.addInstance({ routineId: routine.id, templateId: t.id, weekday: 0, startMin: 600 as never })
    await synced()
    const before = await snapshot()
    await repo.moveInstances([inst.id], 0, 30)
    await synced()
    const movedAt = (await db.instances.get(inst.id))!.updatedAt
    await new Promise((r) => setTimeout(r, 2))
    await restore(before)
    const row = (await db.instances.get(inst.id))!
    expect(row.startMin).toBe(600)
    expect(row.dirty).toBe(true)
    expect(row.updatedAt).toBeGreaterThan(movedAt)
  })
})

/** As after a sync: nothing left to push. */
async function synced() {
  await db.routines.toCollection().modify({ dirty: false })
  await db.templates.toCollection().modify({ dirty: false })
  await db.instances.toCollection().modify({ dirty: false })
}
