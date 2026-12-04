import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '@/data/db'

/**
 * Backs recordings up to Supabase Storage. Audio is far too big for the jsonb
 * row sync, so it rides its own queue: the local `audio` table says what still
 * needs uploading (`uploaded: false`) or deleting (`removed: true`). A failure
 * leaves the row as it was, so the next sync tries again and nothing local is
 * ever dropped before the copy in Storage exists.
 */
export interface AudioStore {
  upload(path: string, blob: Blob, mime: string): Promise<void>
  download(path: string): Promise<Blob>
  remove(paths: string[]): Promise<void>
}

const BUCKET = 'recordings'
const pathOf = (userId: string, recordingId: string) => `${userId}/${recordingId}`

export function supabaseAudioStore(client: SupabaseClient): AudioStore {
  const bucket = () => client.storage.from(BUCKET)
  return {
    async upload(path, blob, mime) {
      const { error } = await bucket().upload(path, blob, { contentType: mime, upsert: true })
      if (error) throw error
    },
    async download(path) {
      const { data, error } = await bucket().download(path)
      if (error || !data) throw error ?? new Error(`no file at ${path}`)
      return data
    },
    async remove(paths) {
      const { error } = await bucket().remove(paths)
      if (error) throw error
    },
  }
}

/** The recording's type, as its log entry describes it. */
async function mimeOf(recordingId: string): Promise<string> {
  const entries = await db.logEntries.toArray()
  for (const entry of entries) {
    const found = entry.recordings.find((r) => r.id === recordingId)
    if (found) return found.mime
  }
  return 'application/octet-stream'
}

export async function syncAudio(store: AudioStore, userId: string): Promise<{ failed: number }> {
  let failed = 0
  const rows = await db.audio.toArray()
  for (const row of rows) {
    try {
      if (row.removed) {
        await store.remove([pathOf(userId, row.id)])
        await db.audio.delete(row.id)
      } else if (!row.uploaded && row.blob) {
        await store.upload(pathOf(userId, row.id), row.blob, await mimeOf(row.id))
        await db.audio.update(row.id, { uploaded: true })
      }
    } catch {
      failed++
    }
  }
  return { failed }
}

let remote: { store: AudioStore; userId: string } | null = null

/** Set while signed in, so a recording missing locally can be fetched. */
export function setAudioRemote(next: { store: AudioStore; userId: string } | null): void {
  remote = next
}

/** The recording's audio if this computer has it. Never touches the network. */
export async function localRecordingBlob(id: string): Promise<Blob | null> {
  return (await db.audio.get(id))?.blob ?? null
}

/** Whether a recording missing here could be fetched from the backup. */
export function canFetchRecordings(): boolean {
  return remote !== null
}

/** The recording's audio: local, or fetched from Storage and kept. Null when
 *  it is neither here nor reachable. */
export async function recordingBlob(id: string): Promise<Blob | null> {
  const row = await db.audio.get(id)
  if (row?.blob) return row.blob
  if (row?.removed || !remote) return null
  try {
    const blob = await remote.store.download(pathOf(remote.userId, id))
    await db.audio.put({ id, blob, uploaded: true, removed: false })
    return blob
  } catch {
    return null
  }
}
