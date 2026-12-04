import { useEffect, useRef, useState } from 'react'
import type { Table } from 'dexie'
import { db } from '@/data/db'
import { onRemoteWrite } from '@/data/remoteWrites'
import type { Instance, LogEntry, Routine, Template } from '@/domain/types'
import { useUi } from './store'

/** Practice log entries ride along so undoing an activity's deletion brings
 *  its log back. They are put back, never cleared: an entry added since the
 *  snapshot stays, because a session must not vanish on Cmd+Z. Audio is left
 *  out; it is never dropped while its entry might come back. */
type Snapshot = { routines: Routine[]; templates: Template[]; instances: Instance[]; logEntries: LogEntry[] }

const MAX_DEPTH = 50
/** Coalesce a burst of writes (e.g. a batch of resizes) into one undo step. */
const DEBOUNCE_MS = 250

export async function snapshot(): Promise<Snapshot> {
  const [routines, templates, instances, logEntries] = await Promise.all([
    db.routines.toArray(), db.templates.toArray(), db.instances.toArray(), db.logEntries.toArray(),
  ])
  return { routines, templates, instances, logEntries }
}

/** Same content, ignoring the sync bookkeeping. Key order does not matter. */
function sameContent(a: object, b: object): boolean {
  const x = a as Record<string, unknown>
  const y = b as Record<string, unknown>
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  keys.delete('updatedAt')
  keys.delete('dirty')
  for (const k of keys) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) return false
  return true
}

type SyncedRow = { id: string; updatedAt: number; deletedAt: number | null; dirty: boolean }

/**
 * Bring one table back to a snapshot with ordinary, sync-visible writes. A row
 * added since is soft-deleted rather than removed, and a row put back gets a
 * fresh stamp: wiping the table instead left sync unaware, and its next pull
 * brought the undone rows straight back. Rows that did not change are left
 * alone, so an undo pushes only what it actually undid.
 */
async function putBack<T extends SyncedRow>(table: Table<T, string>, rows: T[], stamp: number): Promise<void> {
  const wanted = new Set(rows.map((r) => r.id))
  for (const current of await table.toArray()) {
    if (!wanted.has(current.id) && current.deletedAt === null) {
      await table.put({ ...current, deletedAt: stamp, updatedAt: stamp, dirty: true })
    }
  }
  for (const row of rows) {
    const current = await table.get(row.id)
    if (current && sameContent(current, row)) continue
    await table.put({ ...row, updatedAt: stamp, dirty: true })
  }
}

export async function restore(s: Snapshot): Promise<void> {
  await db.transaction('rw', [db.routines, db.templates, db.instances, db.logEntries], async () => {
    const stamp = Date.now()
    await putBack(db.routines, s.routines, stamp)
    await putBack(db.templates, s.templates, stamp)
    await putBack(db.instances, s.instances, stamp)
    // Log entries are only put back, never deleted (see Snapshot).
    for (const entry of s.logEntries) {
      const current = await db.logEntries.get(entry.id)
      if (current && sameContent(current, entry)) continue
      await db.logEntries.put({ ...entry, updatedAt: stamp, dirty: true })
    }
  })
}

/**
 * Whole-state undo/redo. A debounced watcher snapshots the database after each
 * settled burst of writes; the previous snapshot becomes an undo step. Undo/redo
 * restore a snapshot wholesale — the UI's live queries repaint themselves, so no
 * other wiring is needed. `changeSignal` is any value that changes on every DB
 * write (the live-query arrays from useRoutineData work well).
 */
export type History = {
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function useHistory(ready: boolean, changeSignal: unknown[]): History {
  const undoStack = useRef<Snapshot[]>([])
  const redoStack = useRef<Snapshot[]>([])
  const baseline = useRef<Snapshot | null>(null)
  // True while a restore is in flight, so the resulting write is not recorded as
  // a fresh edit but simply re-baselines.
  const applying = useRef(false)
  // The stacks are refs (a restore must not wait on a render); this mirrors
  // their sizes so the undo and redo buttons can grey out.
  const [depth, setDepth] = useState({ undo: 0, redo: 0 })
  const sync = () => setDepth({ undo: undoStack.current.length, redo: redoStack.current.length })

  // The starting point is taken at once, not after the debounce: an edit made
  // in the first moments would otherwise become the baseline itself, with
  // nothing before it to undo back to.
  useEffect(() => {
    if (!ready || baseline.current) return
    void snapshot().then((snap) => { if (!baseline.current) baseline.current = snap })
  }, [ready])

  // Rows a sync pull wrote are someone else's edit, not an undo step: the next
  // settled snapshot re-baselines instead. Undoing them would delete another
  // device's work on the server.
  useEffect(() => onRemoteWrite(() => { applying.current = true }), [])

  useEffect(() => {
    if (!ready) return
    const id = setTimeout(async () => {
      const snap = await snapshot()
      if (applying.current) { baseline.current = snap; applying.current = false; return }
      if (baseline.current === null) { baseline.current = snap; return }
      undoStack.current.push(baseline.current)
      if (undoStack.current.length > MAX_DEPTH) undoStack.current.shift()
      redoStack.current = []
      baseline.current = snap
      sync()
    }, DEBOUNCE_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ...changeSignal])

  const step = useRef({
    async undo() {
      if (applying.current || undoStack.current.length === 0 || !baseline.current) return
      applying.current = true
      redoStack.current.push(baseline.current)
      const prev = undoStack.current.pop()!
      sync()
      useUi.getState().clearSelection()
      useUi.getState().close()
      await restore(prev)
    },
    async redo() {
      if (applying.current || redoStack.current.length === 0 || !baseline.current) return
      applying.current = true
      undoStack.current.push(baseline.current)
      const next = redoStack.current.pop()!
      sync()
      useUi.getState().clearSelection()
      useUi.getState().close()
      await restore(next)
    },
  }).current

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) void step.redo()
        else void step.undo()
      } else if (key === 'y') {
        event.preventDefault()
        void step.redo()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [step])

  return {
    undo: () => void step.undo(),
    redo: () => void step.redo(),
    canUndo: depth.undo > 0,
    canRedo: depth.redo > 0,
  }
}
