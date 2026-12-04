import { useEffect, useRef } from 'react'
import { db } from '@/data/db'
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

export async function restore(s: Snapshot): Promise<void> {
  await db.transaction('rw', [db.routines, db.templates, db.instances, db.logEntries], async () => {
    await Promise.all([db.routines.clear(), db.templates.clear(), db.instances.clear()])
    await Promise.all([
      db.routines.bulkAdd(s.routines),
      db.templates.bulkAdd(s.templates),
      db.instances.bulkAdd(s.instances),
    ])
    // Stamped as fresh writes, so the put-back version also wins on sync.
    for (const entry of s.logEntries) {
      const current = await db.logEntries.get(entry.id)
      if (current && JSON.stringify({ ...current, updatedAt: 0, dirty: false }) === JSON.stringify({ ...entry, updatedAt: 0, dirty: false })) continue
      await db.logEntries.put({ ...entry, updatedAt: Date.now(), dirty: true })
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
export function useHistory(ready: boolean, changeSignal: unknown[]): void {
  const undoStack = useRef<Snapshot[]>([])
  const redoStack = useRef<Snapshot[]>([])
  const baseline = useRef<Snapshot | null>(null)
  // True while a restore is in flight, so the resulting write is not recorded as
  // a fresh edit but simply re-baselines.
  const applying = useRef(false)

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
    }, DEBOUNCE_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ...changeSignal])

  useEffect(() => {
    async function undo() {
      if (applying.current || undoStack.current.length === 0 || !baseline.current) return
      applying.current = true
      redoStack.current.push(baseline.current)
      const prev = undoStack.current.pop()!
      useUi.getState().clearSelection()
      useUi.getState().close()
      await restore(prev)
    }
    async function redo() {
      if (applying.current || redoStack.current.length === 0 || !baseline.current) return
      applying.current = true
      undoStack.current.push(baseline.current)
      const next = redoStack.current.pop()!
      useUi.getState().clearSelection()
      useUi.getState().close()
      await restore(next)
    }
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) void redo()
        else void undo()
      } else if (key === 'y') {
        event.preventDefault()
        void redo()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}
