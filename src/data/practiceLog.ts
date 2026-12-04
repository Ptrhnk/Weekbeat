import type { LogEntry, Recording } from '@/domain/types'
import { db } from './db'
import { now, touched } from './repo'

/** Supabase's free plan refuses larger files, so refuse them here first. */
export const MAX_RECORDING_BYTES = 50 * 1024 * 1024

export class RecordingTooLarge extends Error {
  constructor() {
    super('That recording is over 50 MB, the most one file can be.')
    this.name = 'RecordingTooLarge'
  }
}

type RecordingMeta = { name: string; mime: string; durationSec: number }

const newId = () => crypto.randomUUID()

async function requireEntry(id: string): Promise<LogEntry> {
  const entry = await db.logEntries.get(id)
  if (!entry || entry.deletedAt !== null) throw new Error(`log entry not found: ${id}`)
  return entry
}

function makeRecording(blob: Blob, meta: RecordingMeta): Recording {
  if (blob.size > MAX_RECORDING_BYTES) throw new RecordingTooLarge()
  return { id: newId(), name: meta.name, mime: meta.mime, durationSec: meta.durationSec, sizeBytes: blob.size }
}

/** The audio waits locally until the backup queue uploads it. */
async function storeAudio(id: string, blob: Blob): Promise<void> {
  await db.audio.put({ id, blob, uploaded: false, removed: false })
}

/** The blob goes at once; the row stays until its stored copy is deleted. */
async function forgetAudio(ids: string[]): Promise<void> {
  for (const id of ids) await db.audio.put({ id, blob: null, uploaded: false, removed: true })
}

/** An entry must hold notes or a recording; one left with neither goes. */
async function buryIfEmpty(entry: LogEntry): Promise<void> {
  if (!entry.text && entry.recordings.length === 0) {
    await db.logEntries.update(entry.id, touched({ deletedAt: now() }))
  }
}

export async function addLogEntry(templateId: string, date: string, text: string): Promise<LogEntry> {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('a log entry needs notes or a recording')
  const entry: LogEntry = {
    id: newId(), templateId, date, text: trimmed, recordings: [], ...touched({}), deletedAt: null,
  }
  await db.logEntries.add(entry)
  return entry
}

export async function updateLogEntry(id: string, patch: { date?: string; text?: string }): Promise<void> {
  await db.transaction('rw', db.logEntries, async () => {
    const entry = await requireEntry(id)
    const next: LogEntry = { ...entry, ...touched({}) }
    if (patch.date !== undefined) next.date = patch.date
    if (patch.text !== undefined) {
      const trimmed = patch.text.trim()
      if (trimmed) next.text = trimmed
      else delete next.text
    }
    await db.logEntries.put(next)
    await buryIfEmpty(next)
  })
}

export async function addRecording(entryId: string, blob: Blob, meta: RecordingMeta): Promise<Recording> {
  const recording = makeRecording(blob, meta)
  await db.transaction('rw', db.logEntries, db.audio, async () => {
    const entry = await requireEntry(entryId)
    await db.logEntries.update(entryId, touched({ recordings: [...entry.recordings, recording] }))
    await storeAudio(recording.id, blob)
  })
  return recording
}

export async function addRecordingAsEntry(
  templateId: string, date: string, blob: Blob, meta: RecordingMeta,
): Promise<LogEntry> {
  const recording = makeRecording(blob, meta)
  const entry: LogEntry = {
    id: newId(), templateId, date, recordings: [recording], ...touched({}), deletedAt: null,
  }
  await db.transaction('rw', db.logEntries, db.audio, async () => {
    await db.logEntries.add(entry)
    await storeAudio(recording.id, blob)
  })
  return entry
}

export async function removeRecording(entryId: string, recordingId: string): Promise<void> {
  await db.transaction('rw', db.logEntries, db.audio, async () => {
    const entry = await requireEntry(entryId)
    const next: LogEntry = { ...entry, recordings: entry.recordings.filter((r) => r.id !== recordingId), ...touched({}) }
    await db.logEntries.put(next)
    await forgetAudio([recordingId])
    await buryIfEmpty(next)
  })
}

export async function deleteLogEntry(id: string): Promise<void> {
  await db.transaction('rw', db.logEntries, db.audio, async () => {
    const entry = await requireEntry(id)
    await db.logEntries.update(id, touched({ deletedAt: now() }))
    await forgetAudio(entry.recordings.map((r) => r.id))
  })
}

/** The activity's log, newest session first. */
export async function liveEntries(templateId: string): Promise<LogEntry[]> {
  const rows = await db.logEntries.where('templateId').equals(templateId).toArray()
  return rows
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
}
