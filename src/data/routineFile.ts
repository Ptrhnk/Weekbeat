import type { Instance, Routine, Template } from '@/domain/types'

/**
 * One routine as a portable file: its shape, the activities it places, and where
 * it places them.
 *
 * Ids, tokens, and sync bookkeeping are deliberately absent. A file is not a row
 * — it may be imported next to the routine it came from, or into another
 * account entirely, and in both cases the import mints fresh ids. Activities are
 * carried by value and matched back by name on the way in, so a file stays
 * readable on a device whose library shares nothing with the exporter's.
 */
export const ROUTINE_FILE_FORMAT = 'weekbeat.routine'
export const ROUTINE_FILE_VERSION = 1

export type RoutineFile = {
  format: typeof ROUTINE_FILE_FORMAT
  version: number
  exportedAt: string
  routine: {
    name: string
    timezone: string
    dayStart: number
    dayEnd: number
    dayOverrides: Routine['dayOverrides']
    suggesterMode: Routine['suggesterMode']
    season?: Routine['season']
  }
  activities: {
    name: string
    icon: string
    color: string
    defaultDurationMin: number
    archived: boolean
    playbook?: string
  }[]
  /** `activity` indexes into `activities` — names are not unique enough to key on. */
  placements: {
    activity: number
    weekday: number
    startMin: number
    durationMin: number
    customDuration: boolean
    note?: string
  }[]
}

/** Build the file for one routine. `templates` may hold the whole library; only
 *  the ones this routine places are carried. */
export function serializeRoutineFile(
  routine: Routine,
  templates: Template[],
  instances: Instance[],
): RoutineFile {
  const used = instances.filter((i) => templates.some((t) => t.id === i.templateId))
  const order: string[] = []
  for (const instance of used) {
    if (!order.includes(instance.templateId)) order.push(instance.templateId)
  }
  const byId = new Map(templates.map((t) => [t.id, t]))

  return {
    format: ROUTINE_FILE_FORMAT,
    version: ROUTINE_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    routine: {
      name: routine.name,
      timezone: routine.timezone,
      dayStart: routine.dayStart,
      dayEnd: routine.dayEnd,
      dayOverrides: routine.dayOverrides,
      suggesterMode: routine.suggesterMode,
      ...(routine.season ? { season: routine.season } : {}),
    },
    activities: order.map((id) => {
      const t = byId.get(id)!
      return {
        name: t.name,
        icon: t.icon,
        color: t.color,
        defaultDurationMin: t.defaultDurationMin,
        archived: t.archived,
        ...(t.playbook ? { playbook: t.playbook } : {}),
      }
    }),
    placements: used.map((i) => ({
      activity: order.indexOf(i.templateId),
      weekday: i.weekday,
      startMin: i.startMin,
      durationMin: i.durationMin,
      customDuration: i.customDuration,
      ...(i.note ? { note: i.note } : {}),
    })),
  }
}

/** A file the user picked was wrong in a way worth explaining to them. */
export class RoutineFileError extends Error {}

function fail(message: string): never {
  throw new RoutineFileError(message)
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)

/**
 * Parse and validate a file's text.
 *
 * Strict about the envelope — a wrong file type or a newer format is something
 * the user must be told about — and forgiving inside it: a missing colour or a
 * placement whose activity index is out of range costs that one field or row,
 * not the import.
 */
export function parseRoutineFile(text: string): RoutineFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    fail('That file is not JSON.')
  }
  if (!isObject(raw)) fail('That file is not a Weekbeat routine.')
  if (raw.format !== ROUTINE_FILE_FORMAT) fail('That file is not a Weekbeat routine.')
  const version = num(raw.version, 0)
  if (version > ROUTINE_FILE_VERSION) {
    fail(`That file was written by a newer version of Weekbeat (format ${version}).`)
  }

  const routine = isObject(raw.routine) ? raw.routine : fail('That routine file has no routine in it.')
  const name = str(routine.name, '').trim()
  if (name === '') fail('That routine file has no name in it.')

  const activities = (Array.isArray(raw.activities) ? raw.activities : []).flatMap((a) => {
    if (!isObject(a)) return []
    const activityName = str(a.name, '').trim()
    if (activityName === '') return []
    return [{
      name: activityName,
      icon: str(a.icon, 'circle'),
      color: str(a.color, '#64748B'),
      defaultDurationMin: Math.max(1, Math.round(num(a.defaultDurationMin, 30))),
      archived: a.archived === true,
      ...(typeof a.playbook === 'string' && a.playbook.trim() !== '' ? { playbook: a.playbook.trim() } : {}),
    }]
  })

  const placements = (Array.isArray(raw.placements) ? raw.placements : []).flatMap((p) => {
    if (!isObject(p)) return []
    const activity = Math.round(num(p.activity, -1))
    const weekday = Math.round(num(p.weekday, -1))
    if (activity < 0 || activity >= activities.length) return []
    if (weekday < 0 || weekday > 6) return []
    const durationMin = Math.round(num(p.durationMin, 0))
    if (durationMin <= 0) return []
    return [{
      activity,
      weekday,
      startMin: Math.round(num(p.startMin, 0)),
      durationMin,
      customDuration: p.customDuration === true,
      ...(typeof p.note === 'string' && p.note.trim() !== '' ? { note: p.note.trim() } : {}),
    }]
  })

  const season = routine.season === 'summer' || routine.season === 'winter' ? routine.season : undefined

  return {
    format: ROUTINE_FILE_FORMAT,
    version,
    exportedAt: str(raw.exportedAt, ''),
    routine: {
      name,
      timezone: str(routine.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone),
      dayStart: num(routine.dayStart, 540),
      dayEnd: num(routine.dayEnd, 1470),
      dayOverrides: isObject(routine.dayOverrides) ? routine.dayOverrides as Routine['dayOverrides'] : {},
      suggesterMode: routine.suggesterMode === 'pick-template' ? 'pick-template' : 'tap-slot',
      ...(season ? { season } : {}),
    },
    activities,
    placements,
  }
}

/** `Summer 2026.weekbeat.json` — the double extension keeps it obvious what
 *  opens it while staying a plain JSON file. */
export function routineFileName(name: string): string {
  const safe = name.trim().replace(/[/\\:*?"<>|]+/g, '-').slice(0, 60) || 'routine'
  return `${safe}.weekbeat.json`
}
