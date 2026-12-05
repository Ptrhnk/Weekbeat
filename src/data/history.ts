import Dexie, { type Transaction } from 'dexie'
import { db } from './db'

/**
 * Undo history, recorded from what the user does rather than guessed from the
 * database changing.
 *
 * Each user action runs through `record`, inside one transaction: the four
 * synced tables are read before and after, and the step keeps only the fields
 * the action changed. Undo writes those fields back as an ordinary edit (fresh
 * stamp, marked dirty), so sync passes it on, and nothing else is touched: not
 * rows another device sent, not the practice log, not fields changed since.
 *
 * Writes that do not go through `record` (sync, switching routines, the
 * practice log) never become steps and cannot disturb the steps that exist.
 */

type TableName = 'routines' | 'templates' | 'instances' | 'logEntries'
const TABLE_NAMES: readonly TableName[] = ['routines', 'templates', 'instances', 'logEntries']

/**
 * Never a change and never written back: sync's bookkeeping, and which routine
 * is on screen. Switching routines is navigation, not an edit; undo puts the
 * step's routine back on screen itself (see `show`).
 */
const IGNORED = new Set(['updatedAt', 'dirty', 'isActive', 'lastUsedAt'])

const MAX_STEPS = 100

type Row = { id: string; deletedAt: number | null } & Record<string, unknown>

type Change = {
  table: TableName
  id: string
  /** Absent when the action created the row. */
  before?: Row
  after?: Row
  /** The fields the action changed. */
  fields: string[]
}

export type Step = {
  id: number
  label: string
  changes: Change[]
  /** The routine on screen before and after the action. */
  activeBefore: string | null
  activeAfter: string | null
}

export type HistoryState = { undoLabel: string | null; redoLabel: string | null; topId: number | null }

const undoStack: Step[] = []
const redoStack: Step[] = []
let nextStepId = 1
/** Bumped by `clearHistory`, so an action or undo already running cannot put a step back. */
let generation = 0

let state: HistoryState = { undoLabel: null, redoLabel: null, topId: null }
const listeners = new Set<() => void>()

function publish(): void {
  const top = undoStack.at(-1)
  state = { undoLabel: top?.label ?? null, redoLabel: redoStack.at(-1)?.label ?? null, topId: top?.id ?? null }
  for (const listener of listeners) listener()
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The same object until the history changes, as `useSyncExternalStore` needs. */
export function getState(): HistoryState {
  return state
}

/** Forget every step: the rows they point at were erased or re-keyed. */
export function clearHistory(): void {
  generation++
  undoStack.length = 0
  redoStack.length = 0
  publish()
}

// One action or undo at a time, in the order they were asked for: two quick
// key presses are two steps, and an undo pressed mid-save undoes that save.
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task)
  queue = run.catch(() => {})
  return run
}

const recording = new WeakSet<Transaction>()

/** Inside an action's transaction, where a nested `record` joins that action's step. */
function insideRecording(): boolean {
  for (let tx: Transaction | undefined = Dexie.currentTransaction; tx; tx = tx.parent) {
    if (recording.has(tx)) return true
  }
  return false
}

const tables = () => TABLE_NAMES.map((name) => db.table<Row, string>(name))

type Rows = Record<TableName, Map<string, Row>>

async function readAll(): Promise<Rows> {
  const all = await Promise.all(tables().map((table) => table.toArray()))
  return Object.fromEntries(
    TABLE_NAMES.map((name, i) => [name, new Map(all[i]!.map((row) => [row.id, row]))]),
  ) as Rows
}

function changedFields(a: Row | undefined, b: Row | undefined): string[] {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])
  return [...keys].filter((key) => !IGNORED.has(key) && JSON.stringify(a?.[key]) !== JSON.stringify(b?.[key]))
}

function diff(before: Rows, after: Rows): Change[] {
  const changes: Change[] = []
  for (const table of TABLE_NAMES) {
    for (const id of new Set([...before[table].keys(), ...after[table].keys()])) {
      const b = before[table].get(id)
      const a = after[table].get(id)
      const fields = changedFields(b, a)
      if (fields.length > 0) changes.push({ table, id, before: b, after: a, fields })
    }
  }
  return changes
}

function activeIn(rows: Rows): string | null {
  for (const routine of rows.routines.values()) {
    if (routine.isActive && routine.deletedAt === null) return routine.id
  }
  return null
}

/**
 * Run a user action as one undo step and return what it returns. An action
 * that changes nothing makes no step; one that throws rolls back and makes
 * none.
 *
 * Catch errors outside the call: a repo function that opens its own
 * transaction and throws aborts this one too, even when the action catches it.
 */
export async function record<T>(label: string, action: () => Promise<T>): Promise<T> {
  return (await recordStep(label, action)).value
}

/** As `record`, also saying which step it made, so a toast can offer to undo exactly that one. */
export function recordStep<T>(label: string, action: () => Promise<T>): Promise<{ value: T; stepId: number | null }> {
  if (insideRecording()) return action().then((value) => ({ value, stepId: null }))
  return serial(async () => {
    const started = generation
    const { value, step } = await db.transaction('rw', tables(), async (tx) => {
      recording.add(tx)
      const before = await readAll()
      const value = await action()
      const after = await readAll()
      const changes = diff(before, after)
      const step: Step | null = changes.length === 0 ? null : {
        id: nextStepId++, label, changes, activeBefore: activeIn(before), activeAfter: activeIn(after),
      }
      return { value, step }
    })
    if (!step || generation !== started) return { value, stepId: null }
    undoStack.push(step)
    if (undoStack.length > MAX_STEPS) undoStack.shift()
    redoStack.length = 0
    publish()
    return { value, stepId: step.id }
  })
}

export function undo(): Promise<Step | null> {
  return serial(() => shift('undo'))
}

export function redo(): Promise<Step | null> {
  return serial(() => shift('redo'))
}

/** Undo `stepId` while it is still the latest step; otherwise do nothing. */
export function undoStep(stepId: number): Promise<Step | null> {
  return serial(async () => (undoStack.at(-1)?.id === stepId ? shift('undo') : null))
}

type Direction = 'undo' | 'redo'

async function shift(direction: Direction): Promise<Step | null> {
  const from = direction === 'undo' ? undoStack : redoStack
  const to = direction === 'undo' ? redoStack : undoStack
  const step = from.at(-1)
  if (!step) return null
  const started = generation
  await db.transaction('rw', tables(), async () => {
    const stamp = Date.now()
    for (const change of step.changes) await write(change, direction, stamp)
    // A session or routine change is only seen on its routine's week.
    if (step.changes.some((c) => c.table === 'routines' || c.table === 'instances')) {
      await show(direction === 'undo' ? step.activeBefore : step.activeAfter, stamp)
    }
    await keepOneActive(stamp)
  })
  if (generation === started) {
    from.pop()
    to.push(step)
    publish()
  }
  return step
}

/**
 * Set one row's changed fields the way `direction` wants them, on top of the
 * row as it is now: fields the step did not change keep whatever happened
 * since, whoever wrote it.
 */
async function write(change: Change, direction: Direction, stamp: number): Promise<void> {
  const table = db.table<Row, string>(change.table)
  const current = await table.get(change.id)
  // Erased since (signed out, claimed into an account): nothing to put back.
  if (!current) return
  const target = direction === 'undo' ? change.before : change.after
  const next: Row = { ...current }
  if (target) {
    for (const field of change.fields) {
      if (field in target) next[field] = target[field]
      else delete next[field]
    }
  } else {
    // The action created this row. Soft-deleted rather than erased, so sync
    // passes the deletion on instead of the next pull bringing the row back.
    next.deletedAt ??= stamp
  }
  if (changedFields(current, next).length === 0) return
  await table.put({ ...next, updatedAt: stamp, dirty: true })
}

/** Put a routine on screen, if it is still there. */
async function show(routineId: string | null, stamp: number): Promise<void> {
  if (!routineId) return
  const target = await db.routines.get(routineId)
  if (!target || target.deletedAt !== null) return
  for (const routine of await db.routines.toArray()) {
    const active = routine.id === routineId
    if (routine.isActive !== active) await db.routines.put({ ...routine, isActive: active, updatedAt: stamp, dirty: true })
  }
}

/** The planner shows the active routine, so while any routine is live, one must be active. */
async function keepOneActive(stamp: number): Promise<void> {
  const live = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
  if (live.length === 0 || live.some((r) => r.isActive)) return
  const latest = live.reduce((a, b) => ((b.lastUsedAt ?? b.updatedAt) > (a.lastUsedAt ?? a.updatedAt) ? b : a))
  await show(latest.id, stamp)
}
