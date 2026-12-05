import { useEffect, useSyncExternalStore } from 'react'
import { db } from '@/data/db'
import * as history from '@/data/history'
import { fadeNextClose } from '@/ui/motion/panelMorph'
import { useUi, type ToastAction } from './store'

/**
 * Undo and redo in the planner: the keys, the buttons' state, and tidying the
 * screen after a step. What a step is and how it is undone lives in
 * `@/data/history`.
 */

/** Panels that leave the week in view. Any other covers it, and keeps the keys for its own unsaved edits. */
const WEEK_IN_VIEW = new Set(['none', 'instance', 'batch'])

/** Let go of what the step just took off the week. */
async function tidy(): Promise<void> {
  const [routines, instances] = await Promise.all([db.routines.toArray(), db.instances.toArray()])
  const active = routines.find((r) => r.isActive && r.deletedAt === null)?.id
  const shown = new Set(instances.filter((i) => i.deletedAt === null && i.routineId === active).map((i) => i.id))
  const ui = useUi.getState()
  if (ui.editing.kind === 'instance' && !shown.has(ui.editing.instanceId)) {
    // Its block is gone from the week: nothing to shrink back into.
    fadeNextClose()
    ui.close()
  }
  const kept = ui.selection.filter((id) => shown.has(id))
  if (kept.length === 0 && ui.selection.length > 0) ui.clearSelection()
  else if (kept.length !== ui.selection.length) ui.setSelection(kept)
  // A drop waiting for its rows to land would wait for a position the undo took away.
  if (ui.dragShift?.settling) ui.setDragShift(null)
}

/** Undo the latest step; with `stepId`, only while that step is the latest (a toast's offer). */
export async function undo(stepId?: number): Promise<void> {
  const step = await (stepId === undefined ? history.undo() : history.undoStep(stepId))
  if (step) await tidy()
}

export async function redo(): Promise<void> {
  if (await history.redo()) await tidy()
}

/** A toast's Undo for the step an action made; nothing to offer when it made none. */
export function undoAction(stepId: number | null): ToastAction | undefined {
  return stepId === null ? undefined : { label: 'Undo', stepId, run: () => undo(stepId) }
}

export type History = {
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
}

/** The buttons' state, and Cmd+Z, Cmd+Shift+Z and Cmd+Y (Ctrl elsewhere). Mount once. */
export function useHistory(): History {
  const state = useSyncExternalStore(history.subscribe, history.getState)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      // A text field keeps its own undo.
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (!WEEK_IN_VIEW.has(useUi.getState().editing.kind)) return
      event.preventDefault()
      if (key === 'y' || event.shiftKey) void redo()
      else void undo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return {
    undo: () => void undo(),
    redo: () => void redo(),
    canUndo: state.undoLabel !== null,
    canRedo: state.redoLabel !== null,
    undoLabel: state.undoLabel,
    redoLabel: state.redoLabel,
  }
}
