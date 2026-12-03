import { MAX_DAY_END, format } from '@/domain/time'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { WEEKDAYS } from '@/domain/types'
import { ROUTINE_FILE_FORMAT, ROUTINE_FILE_VERSION, type RoutineFile } from './routineFile'

/**
 * A routine as plain lines — the form a Claude chat writes and a person can read:
 *
 *   Routine: Winter focus
 *   Mon
 *   07:00-08:00 Gym
 *
 * Parsing is forgiving because the text is a whole chat reply: anything that is
 * not a name, day or block line is chatter and skipped. Only a line that starts
 * like a time and still fails is reported, so a mangled block never vanishes
 * silently while prose that happens to start with a digit stays quiet.
 */

/** How activities the library lacks are dressed. Injected so this file stays free of UI code. */
export type TextImportStyle = { iconFor: (name: string) => string; colors: readonly string[] }

export type RoutineTextResult = {
  file: RoutineFile
  /** Names of activities the library does not have yet, in first-seen order. */
  newActivities: string[]
  /** Original lines that looked like a block but could not be used. */
  dropped: string[]
  /** Pairs of blocks on the same weekday whose spans intersect. */
  overlaps: number
}

const FALLBACK_NAME = 'From Claude'
const DEFAULT_DAY_START = 540
const DEFAULT_DAY_END = 1470

const EN_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const DAY_NAMES: string[][] = [
  ['mon', 'monday', 'po', 'pondělí'],
  ['tue', 'tuesday', 'út', 'úterý'],
  ['wed', 'wednesday', 'st', 'středa'],
  ['thu', 'thursday', 'čt', 'čtvrtek'],
  ['fri', 'friday', 'pá', 'pátek'],
  ['sat', 'saturday', 'so', 'sobota'],
  ['sun', 'sunday', 'ne', 'neděle'],
]
const DAY_BY_NAME = new Map<string, Weekday>(
  DAY_NAMES.flatMap((names, day) => names.map((n) => [n, day as Weekday])),
)

const ROUTINE_RE = /^routine\s*:\s*(.+)$/i
const BLOCK_RE = /^(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})\s+(.+)$/
const TIME_LIKE_RE = /^\d{1,2}([:.]\d{2}|\s*(am|pm)\b)/i

/** Same rule as the file import, so " gym " lands on the library's "Gym". */
const activityKey = (name: string) => name.trim().toLowerCase()

/** Markdown Claude tends to wrap lines in (bold, headings, code fences, bullets) carries no meaning here. */
function clean(line: string): string {
  return line.replace(/[*_#`]/g, '').trim().replace(/^[-•]\s*/, '')
}

function minutes(hours: string, mins: string, isEnd: boolean): number | null {
  const h = Number(hours)
  const m = Number(mins)
  if (m > 59 || h > 24 || (h === 24 && (!isEnd || m > 0))) return null
  return h * 60 + m
}

/** Most common length; a tie goes to the shorter one. */
function commonDuration(durations: number[]): number {
  const counts = new Map<number, number>()
  for (const d of durations) counts.set(d, (counts.get(d) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0]
}

type Block = { key: string; name: string; weekday: Weekday; startMin: number; durationMin: number }

export function parseRoutineText(text: string, library: Template[], style: TextImportStyle): RoutineTextResult {
  let name = ''
  let day: Weekday | null = null
  const blocks: Block[] = []
  const dropped: string[] = []

  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw)
    if (line === '') continue

    const named = ROUTINE_RE.exec(line)
    if (named) { name ||= named[1]!.trim(); continue }

    const weekday = DAY_BY_NAME.get(line.replace(/:$/, '').trim().toLowerCase())
    if (weekday !== undefined) { day = weekday; continue }

    const match = BLOCK_RE.exec(line)
    const start = match ? minutes(match[1]!, match[2]!, false) : null
    const end = match ? minutes(match[3]!, match[4]!, true) : null
    if (match && start !== null && end !== null && day !== null) {
      const activity = match[5]!.trim()
      blocks.push({
        key: activityKey(activity),
        name: activity,
        weekday: day,
        startMin: start,
        durationMin: end > start ? end - start : end + 1440 - start,
      })
    } else if (TIME_LIKE_RE.test(line)) {
      dropped.push(raw.trim())
    }
  }

  const byKey = new Map(library.map((t) => [activityKey(t.name), t]))
  const order: string[] = []
  for (const b of blocks) if (!order.includes(b.key)) order.push(b.key)

  const newActivities: string[] = []
  const activities = order.map((key) => {
    const known = byKey.get(key)
    if (known) {
      return {
        name: known.name, icon: known.icon, color: known.color,
        defaultDurationMin: known.defaultDurationMin, archived: known.archived,
      }
    }
    const mine = blocks.filter((b) => b.key === key)
    const activityName = mine[0]!.name
    const color = style.colors[newActivities.length % style.colors.length]!
    newActivities.push(activityName)
    return {
      name: activityName, icon: style.iconFor(activityName), color,
      defaultDurationMin: commonDuration(mine.map((b) => b.durationMin)), archived: false,
    }
  })

  const placements = blocks.map((b) => {
    const activity = order.indexOf(b.key)
    return {
      activity,
      weekday: b.weekday,
      startMin: b.startMin,
      durationMin: b.durationMin,
      customDuration: b.durationMin !== activities[activity]!.defaultDurationMin,
    }
  })

  let overlaps = 0
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i]!
      const b = blocks[j]!
      if (a.weekday === b.weekday
        && a.startMin < b.startMin + b.durationMin && b.startMin < a.startMin + a.durationMin) overlaps++
    }
  }

  const dayStart = blocks.length
    ? Math.floor(Math.min(...blocks.map((b) => b.startMin)) / 60) * 60
    : DEFAULT_DAY_START
  const dayEnd = blocks.length
    ? Math.min(MAX_DAY_END, Math.ceil(Math.max(...blocks.map((b) => b.startMin + b.durationMin)) / 60) * 60)
    : DEFAULT_DAY_END

  return {
    file: {
      format: ROUTINE_FILE_FORMAT,
      version: ROUTINE_FILE_VERSION,
      exportedAt: new Date().toISOString(),
      routine: {
        name: name || FALLBACK_NAME,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        dayStart,
        dayEnd,
        dayOverrides: {},
        suggesterMode: 'tap-slot',
      },
      activities,
      placements,
    },
    newActivities,
    dropped,
    overlaps,
  }
}

/**
 * Write a routine in the same lines the parser reads. A block stored past
 * midnight (start ≥ 24:00) is written under the next day, as the format asks
 * Claude to do, so the text reads the way a person thinks of the week.
 */
export function formatRoutineText(routine: Routine, templates: Template[], instances: Instance[]): string {
  const nameOf = new Map(templates.map((t) => [t.id, t.name]))
  const days = new Map<Weekday, { start: number; line: string }[]>()

  for (const i of instances) {
    if (i.routineId !== routine.id || i.deletedAt !== null) continue
    const name = nameOf.get(i.templateId)
    if (name === undefined) continue
    const weekday = ((i.weekday + Math.floor(i.startMin / 1440)) % 7) as Weekday
    const start = i.startMin % 1440
    const line = `${format(start as Min)}-${format((start + i.durationMin) as Min)} ${name}`
    days.set(weekday, [...(days.get(weekday) ?? []), { start, line }])
  }

  const lines = [`Routine: ${routine.name}`]
  for (const weekday of WEEKDAYS) {
    const blocks = days.get(weekday)
    if (!blocks) continue
    lines.push(EN_SHORT[weekday], ...blocks.sort((a, b) => a.start - b.start).map((b) => b.line))
  }
  return lines.join('\n')
}
