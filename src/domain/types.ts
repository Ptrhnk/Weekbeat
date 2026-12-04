/** Minutes from local midnight. Branded so a raw number cannot be stored as a time. */
export type Min = number & { readonly __brand: 'Min' }

/** 0 = Monday, matching the Po–Ne ordering of the source spreadsheet. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6]
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: 'Po', 1: 'Út', 2: 'St', 3: 'Čt', 4: 'Pá', 5: 'So', 6: 'Ne',
}

/** A time range within a single weekday. `start` may exceed 1440 (past midnight). */
export type Span = { start: Min; duration: number }

export type SuggesterMode = 'tap-slot' | 'pick-template'

/**
 * Which half of the year a routine belongs to. Purely a way of grouping
 * routines — the activity library stays global, so every activity is available
 * in both.
 */
export type Season = 'winter' | 'summer'

type Synced = {
  updatedAt: number
  deletedAt: number | null
  dirty: boolean
}

export type Routine = Synced & {
  id: string
  name: string
  timezone: string
  dayStart: Min
  dayEnd: Min
  dayOverrides: Partial<Record<Weekday, { start?: Min; end?: Min }>>
  suggesterMode: SuggesterMode
  publicToken: string
  isActive: boolean
  /**
   * When the routine was made, and when it was last switched to. Both are
   * optional because sync can deliver rows written before they existed; readers
   * fall back to `updatedAt` via `routineCreatedAt` / `routineLastUsedAt`.
   */
  createdAt?: number
  lastUsedAt?: number
  /** Optional for the same reason; read it through `routineSeason`. */
  season?: Season
}

export type Template = Synced & {
  id: string
  name: string
  icon: string
  color: string
  defaultDurationMin: number
  archived: boolean
  /** Manual palette order, lowest first. Set on create, rewritten on reorder. */
  sortIndex: number
  /** Lasting guidance for this activity, usually pasted from Claude (light
   *  markdown). Shown on every block that places it. Absent when empty. */
  playbook?: string
}

export type Instance = Synced & {
  id: string
  routineId: string
  templateId: string
  weekday: Weekday
  startMin: Min
  durationMin: number
  customDuration: boolean
  /** Free text from the user or Claude: practice ideas, links. Absent when empty. */
  note?: string
}

/** One audio file in a practice log entry. The audio itself is not here: it
 *  sits in the local `audio` table, keyed by this id, and in Storage. */
export type Recording = {
  id: string
  name: string
  mime: string
  durationSec: number
  sizeBytes: number
}

/** One session in an activity's practice log. Has notes, recordings, or both. */
export type LogEntry = Synced & {
  id: string
  templateId: string
  /** Local calendar day, YYYY-MM-DD. */
  date: string
  text?: string
  recordings: Recording[]
}

/** A recording's audio on this device. Never synced as a row: `uploaded` says
 *  whether Storage has it, and a `removed` row (blob gone) waits for its stored
 *  file to be deleted on the next sync. */
export type AudioRow = {
  id: string
  blob: Blob | null
  uploaded: boolean
  removed: boolean
}
