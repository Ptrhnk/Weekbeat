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
})
