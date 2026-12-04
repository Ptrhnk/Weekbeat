import { db } from '@/data/db'
import type { Instance, LogEntry, Routine, Template } from '@/domain/types'
import { notifyRemoteWrite } from '@/data/remoteWrites'

/**
 * Local-first sync (spec §9). IndexedDB is the source of truth; this engine
 * mirrors it to a backend. Deliberately simple because there is exactly one
 * writer: push every dirty row, then pull everything changed since the last
 * watermark and apply it last-write-wins on `updatedAt`.
 *
 * The backend is a port so tests run against an in-memory fake — no network.
 */
export type Snapshot = {
  templates: Template[]; routines: Routine[]; instances: Instance[]; logEntries: LogEntry[]
}

export interface SyncBackend {
  /** Upsert dirty rows. The server records its own receive time. Returns the
   *  rows it stored when that is fewer than were sent (a table not set up yet);
   *  only those lose their dirty flag. */
  push(rows: Snapshot): Promise<Snapshot | void>
  /** Rows changed on the server strictly after `since`, and the new watermark. */
  pull(since: number): Promise<{ rows: Snapshot; watermark: number }>
}

/**
 * The watermark is per account. Sharing one key across accounts means signing
 * into a second one carries the first one's timestamp, so every row the second
 * account changed before that moment is never pulled — a silently incomplete
 * library rather than a visible failure.
 */
function watermarkKey(userId: string): string {
  return `calendizer:syncWatermark:${userId}`
}

function getWatermark(userId: string): number {
  return Number(localStorage.getItem(watermarkKey(userId)) ?? 0)
}

function setWatermark(userId: string, value: number): void {
  localStorage.setItem(watermarkKey(userId), String(value))
}

/** Forget an account's cursor, so its next sync pulls that library from scratch. */
export function clearWatermark(userId: string): void {
  localStorage.removeItem(watermarkKey(userId))
}

async function dirtyRows(): Promise<Snapshot> {
  return {
    templates: (await db.templates.toArray()).filter((r) => r.dirty),
    routines: (await db.routines.toArray()).filter((r) => r.dirty),
    instances: (await db.instances.toArray()).filter((r) => r.dirty),
    logEntries: (await db.logEntries.toArray()).filter((r) => r.dirty),
  }
}

function isEmpty(snapshot: Snapshot): boolean {
  return snapshot.templates.length === 0 && snapshot.routines.length === 0
    && snapshot.instances.length === 0 && snapshot.logEntries.length === 0
}

/**
 * Clear the dirty flag only where the row is unchanged since it was pushed. A
 * write that lands during the push keeps its newer `updatedAt`, stays dirty, and
 * drains on the next sync. Clearing the flag must not bump `updatedAt`.
 */
async function clearDirty(pushed: Snapshot): Promise<void> {
  await db.transaction('rw', [db.templates, db.routines, db.instances, db.logEntries], async () => {
    for (const row of pushed.templates) {
      const current = await db.templates.get(row.id)
      if (current && current.updatedAt === row.updatedAt) await db.templates.update(row.id, { dirty: false })
    }
    for (const row of pushed.routines) {
      const current = await db.routines.get(row.id)
      if (current && current.updatedAt === row.updatedAt) await db.routines.update(row.id, { dirty: false })
    }
    for (const row of pushed.instances) {
      const current = await db.instances.get(row.id)
      if (current && current.updatedAt === row.updatedAt) await db.instances.update(row.id, { dirty: false })
    }
    for (const row of pushed.logEntries) {
      const current = await db.logEntries.get(row.id)
      if (current && current.updatedAt === row.updatedAt) await db.logEntries.update(row.id, { dirty: false })
    }
  })
}

/** Apply pulled rows last-write-wins: a newer `updatedAt` wins, otherwise skip. */
async function applyPulled(pulled: Snapshot): Promise<void> {
  let wrote = false
  await db.transaction('rw', [db.templates, db.routines, db.instances, db.logEntries], async () => {
    for (const row of pulled.templates) {
      const current = await db.templates.get(row.id)
      if (!current || row.updatedAt > current.updatedAt) { await db.templates.put({ ...row, dirty: false }); wrote = true }
    }
    for (const row of pulled.routines) {
      const current = await db.routines.get(row.id)
      if (!current || row.updatedAt > current.updatedAt) { await db.routines.put({ ...row, dirty: false }); wrote = true }
    }
    for (const row of pulled.instances) {
      const current = await db.instances.get(row.id)
      if (!current || row.updatedAt > current.updatedAt) { await db.instances.put({ ...row, dirty: false }); wrote = true }
    }
    for (const row of pulled.logEntries) {
      const current = await db.logEntries.get(row.id)
      if (!current || row.updatedAt > current.updatedAt) { await db.logEntries.put({ ...row, dirty: false }); wrote = true }
    }
  })
  if (wrote) notifyRemoteWrite()
}

/**
 * Fetch and apply the account's rows without sending anything.
 *
 * Claiming anonymous work needs this: the local library has to be reconciled
 * against what the account already holds *before* anything is pushed, or the
 * duplicates are already uploaded by the time you could have merged them.
 */
export async function pullOnly(backend: SyncBackend, userId: string): Promise<void> {
  const { rows, watermark } = await backend.pull(getWatermark(userId))
  await applyPulled(rows)
  setWatermark(userId, watermark)
}

export async function sync(backend: SyncBackend, userId: string): Promise<void> {
  const outgoing = await dirtyRows()
  if (!isEmpty(outgoing)) {
    const accepted = await backend.push(outgoing)
    await clearDirty(accepted ?? outgoing)
  }

  await pullOnly(backend, userId)
}
