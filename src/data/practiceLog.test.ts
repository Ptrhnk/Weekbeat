import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import * as log from './practiceLog'
import * as repo from './repo'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const meta = { name: 'Memo', mime: 'audio/mp4', durationSec: 60 }

async function piano() {
  return repo.createTemplate({ name: 'Piano', icon: '🎹', color: '#EC4899', defaultDurationMin: 60 })
}

describe('practice log', () => {
  it('adds a text entry and lists newest date first', async () => {
    const t = await piano()
    await log.addLogEntry(t.id, '2026-12-01', 'First')
    await log.addLogEntry(t.id, '2026-12-04', '  Second  ')
    const entries = await log.liveEntries(t.id)
    expect(entries.map((e) => e.date)).toEqual(['2026-12-04', '2026-12-01'])
    expect(entries[0]!.text).toBe('Second')
    expect(entries[0]!.dirty).toBe(true)
  })

  it('refuses an empty text entry', async () => {
    const t = await piano()
    await expect(log.addLogEntry(t.id, '2026-12-01', '   ')).rejects.toThrow()
  })

  it('refuses a recording over 50 MB', async () => {
    const t = await piano()
    const entry = await log.addLogEntry(t.id, '2026-12-01', 'Notes')
    const big = new Blob([new Uint8Array(log.MAX_RECORDING_BYTES + 1)])
    await expect(log.addRecording(entry.id, big, meta)).rejects.toBeInstanceOf(log.RecordingTooLarge)
    await expect(log.addRecording(entry.id, big, meta)).rejects.toThrow('That recording is over 50 MB, the most one file can be.')
    expect(await db.audio.count()).toBe(0)
    expect((await db.logEntries.get(entry.id))!.recordings).toEqual([])
  })

  it('adding a recording stores the blob locally, not uploaded', async () => {
    const t = await piano()
    const entry = await log.addRecordingAsEntry(t.id, '2026-12-02', new Blob(['abc']), meta)
    const rec = entry.recordings[0]!
    expect(rec).toMatchObject({ name: 'Memo', mime: 'audio/mp4', durationSec: 60, sizeBytes: 3 })
    const row = await db.audio.get(rec.id)
    expect(row).toMatchObject({ uploaded: false, removed: false })
    expect(row!.blob).not.toBeNull()
    expect(entry.date).toBe('2026-12-02')
  })

  it('removing the last recording of a text-less entry deletes the entry', async () => {
    const t = await piano()
    const entry = await log.addRecordingAsEntry(t.id, '2026-12-02', new Blob(['abc']), meta)
    const rec = entry.recordings[0]!
    await log.removeRecording(entry.id, rec.id)
    expect(await log.liveEntries(t.id)).toEqual([])
    expect(await db.audio.get(rec.id)).toMatchObject({ blob: null, removed: true })
  })

  it('removing a recording keeps an entry that still has notes', async () => {
    const t = await piano()
    const entry = await log.addLogEntry(t.id, '2026-12-02', 'Notes')
    const rec = await log.addRecording(entry.id, new Blob(['abc']), meta)
    await log.removeRecording(entry.id, rec.id)
    const [kept] = await log.liveEntries(t.id)
    expect(kept!.recordings).toEqual([])
    expect(kept!.text).toBe('Notes')
  })

  it('clearing the notes of an entry without recordings deletes it', async () => {
    const t = await piano()
    const entry = await log.addLogEntry(t.id, '2026-12-02', 'Notes')
    await log.updateLogEntry(entry.id, { text: '  ' })
    expect(await log.liveEntries(t.id)).toEqual([])
  })

  it('updates the date and notes', async () => {
    const t = await piano()
    const entry = await log.addLogEntry(t.id, '2026-12-02', 'Notes')
    await log.updateLogEntry(entry.id, { date: '2026-12-03', text: 'Better' })
    expect(await log.liveEntries(t.id)).toMatchObject([{ date: '2026-12-03', text: 'Better' }])
  })

  it('deleting an entry marks its recordings removed', async () => {
    const t = await piano()
    const entry = await log.addRecordingAsEntry(t.id, '2026-12-02', new Blob(['abc']), meta)
    await log.deleteLogEntry(entry.id)
    expect(await log.liveEntries(t.id)).toEqual([])
    expect((await db.logEntries.get(entry.id))!.deletedAt).not.toBeNull()
    expect(await db.audio.get(entry.recordings[0]!.id)).toMatchObject({ blob: null, removed: true })
  })
})
