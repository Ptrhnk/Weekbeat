import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import * as log from '@/data/practiceLog'
import * as repo from '@/data/repo'
import { recordingBlob, setAudioRemote, syncAudio, type AudioStore } from './audioBackup'

const USER = 'user-1'
const meta = { name: 'Memo', mime: 'audio/mp4', durationSec: 5 }

class FakeStore implements AudioStore {
  files = new Map<string, { blob: Blob; mime: string }>()
  failUploads = 0
  removed: string[] = []
  async upload(path: string, blob: Blob, mime: string) {
    if (this.failUploads > 0) { this.failUploads--; throw new Error('offline') }
    this.files.set(path, { blob, mime })
  }
  async download(path: string) {
    const file = this.files.get(path)
    if (!file) throw new Error('not found')
    return file.blob
  }
  async remove(paths: string[]) {
    for (const p of paths) { this.files.delete(p); this.removed.push(p) }
  }
}

async function recording() {
  const t = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
  const entry = await log.addRecordingAsEntry(t.id, '2026-12-04', new Blob(['abc']), meta)
  return { entry, rec: entry.recordings[0]! }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})
afterEach(() => setAudioRemote(null))

describe('syncAudio', () => {
  it('uploads pending audio and marks it uploaded', async () => {
    const { rec } = await recording()
    const store = new FakeStore()
    expect(await syncAudio(store, USER)).toEqual({ failed: 0 })
    expect(store.files.get(`${USER}/${rec.id}`)?.mime).toBe('audio/mp4')
    expect(await db.audio.get(rec.id)).toMatchObject({ uploaded: true, removed: false })
  })

  it('a failed upload keeps the blob and stays pending', async () => {
    const { rec } = await recording()
    const store = new FakeStore()
    store.failUploads = 1
    expect(await syncAudio(store, USER)).toEqual({ failed: 1 })
    const row = await db.audio.get(rec.id)
    expect(row).toMatchObject({ uploaded: false })
    expect(row!.blob).not.toBeNull()
    expect(await syncAudio(store, USER)).toEqual({ failed: 0 })
    expect(await db.audio.get(rec.id)).toMatchObject({ uploaded: true })
  })

  it('removes stored files for removed recordings and forgets them', async () => {
    const { entry, rec } = await recording()
    const store = new FakeStore()
    await syncAudio(store, USER)
    await log.deleteLogEntry(entry.id)
    await syncAudio(store, USER)
    expect(store.removed).toEqual([`${USER}/${rec.id}`])
    expect(await db.audio.get(rec.id)).toBeUndefined()
  })
})

describe('recordingBlob', () => {
  it('returns the local blob', async () => {
    const { rec } = await recording()
    expect(await (await recordingBlob(rec.id))!.text()).toBe('abc')
  })

  it('downloads and caches a missing blob', async () => {
    const { rec } = await recording()
    const store = new FakeStore()
    await syncAudio(store, USER)
    await db.audio.delete(rec.id) // as on another computer
    setAudioRemote({ store, userId: USER })
    expect(await (await recordingBlob(rec.id))!.text()).toBe('abc')
    expect(await db.audio.get(rec.id)).toMatchObject({ uploaded: true, removed: false })
  })

  it('is null when not local and no remote is set', async () => {
    const { rec } = await recording()
    await db.audio.delete(rec.id)
    expect(await recordingBlob(rec.id)).toBeNull()
  })

  it('is null when the download fails', async () => {
    const { rec } = await recording()
    await db.audio.delete(rec.id)
    setAudioRemote({ store: new FakeStore(), userId: USER })
    expect(await recordingBlob(rec.id)).toBeNull()
  })
})
