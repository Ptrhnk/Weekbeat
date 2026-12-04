import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import * as log from '@/data/practiceLog'
import * as repo from '@/data/repo'
import { signOutBlocker } from './signOutCheck'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function talk() {
  return repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000', defaultDurationMin: 30 })
}

describe('signOutBlocker', () => {
  it('lets sign-out go ahead when everything is backed up', async () => {
    expect(await signOutBlocker()).toBeNull()
  })

  it('refuses while a log entry has not reached the server', async () => {
    const t = await talk()
    await log.addLogEntry(t.id, '2026-12-01', 'Notes only')
    // Rows sync before this check; a log entry still dirty means the server
    // has no log table yet.
    await db.templates.update(t.id, { dirty: false })
    expect(await signOutBlocker()).toBe(
      "Your practice log isn't backed up yet. Run the practice log setup in Supabase, then sign out.",
    )
  })

  it('refuses while a recording is not uploaded', async () => {
    const t = await talk()
    const entry = await log.addRecordingAsEntry(t.id, '2026-12-01', new Blob(['abc']), { name: 'M', mime: 'audio/mp4', durationSec: 1 })
    await db.logEntries.update(entry.id, { dirty: false })
    expect(await signOutBlocker()).toBe('Some recordings are not backed up yet. Check your connection and try again.')
  })

  it('a removed recording waiting for deletion does not block', async () => {
    await db.audio.put({ id: 'gone', blob: null, uploaded: false, removed: true })
    expect(await signOutBlocker()).toBeNull()
  })
})
