import { MAX_DAY_END, format } from '@/domain/time'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { WEEKDAYS } from '@/domain/types'
import { pickColors } from '@/domain/library'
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
export type TextImportStyle = {
  iconFor: (name: string) => string
  colors: readonly string[]
  /** Whether Claude's bracketed icon name is one the app can draw. */
  isIcon: (name: string) => boolean
}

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
/**
 * A day line may carry a note ("Tuesday (light day)", "Wednesday – rest"). The
 * Czech two-letter labels only ever match a whole line: as a prefix, "So, here's
 * the plan" would turn into Saturday.
 */
const DAY_PREFIX_RE = new RegExp(
  `^(${DAY_NAMES.flat().filter((n) => n.length > 2).join('|')})\\s*([:(\\-–—,]|$)`, 'iu',
)

const ROUTINE_RE = /^routine\s*:\s*(.+)$/i
/** "Note: …" under a block, optionally list-, quote- or bold-dressed. A closing
 *  "**" is only taken when the marker opened with one, so "Note: **legs**"
 *  keeps its bold. The text after the marker is kept raw: `clean` would strip
 *  "__" out of URLs. */
const NOTE_RE = /^(?:[-•+*>]\s+|\d+[.)]\s+)?(?:(\*\*|__)notes?(?:\s*:\1|\1\s*:)|notes?\s*:)\s*(.*)$/i
/** Optional separator before the name ("08:00 — Gym", "08:00: Gym"). A 12-hour
 *  "pm" after the range is refused, not read as part of the name. */
const BLOCK_RE = /^(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})(?!\s*[ap]\.?m\b)(?:\s*[:|·—–-])?\s+(\S.*)$/i
/** A trailing "[heart-pulse]" is the icon Claude picked. Only an icon-shaped
 *  slug counts, so "Study [Math 2]" keeps its brackets as part of the name. */
const ICON_SUFFIX_RE = /\s*\[([a-z0-9]+(?:-[a-z0-9]+)*)\]$/
const TIME_LIKE_RE = /^\d{1,2}([:.]\d{2}|\s*(am|pm)\b)/i
const TIME_RANGE_RE = /\d{1,2}[:.]\d{2}\s*[-–—]\s*\d{1,2}[:.]\d{2}/
/** 05:00 — a block that starts and ends before this belongs to the night before
 *  (MAX_DAY_END − 24 h), the way the grid draws a day that runs past midnight. */
const NIGHT_END = MAX_DAY_END - 1440

/** Same rule as the file import, so " gym " lands on the library's "Gym". */
const activityKey = (name: string) => name.trim().toLowerCase()

/**
 * Strip the markdown Claude wraps lines in: table pipes, bold, code ticks,
 * headings, list markers. Only wrappers go — a '#' or '_' inside a name
 * ("C# study", "self_care") is part of it.
 */
function clean(line: string): string {
  let s = line.trim()
  if (s.startsWith('|')) s = s.split('|').map((cell) => cell.trim()).filter(Boolean).join(' ')
  s = s.replace(/`/g, '').replace(/\*\*|__/g, '').trim()
  s = s.replace(/^#+\s*/, '').replace(/^(\d+[.)]|[-•+*])\s+/, '')
  return s.replace(/^[*_](.+)[*_]$/, '$1').trim()
}

function dayOf(line: string): Weekday | undefined {
  const exact = DAY_BY_NAME.get(line.replace(/:$/, '').trim().toLowerCase())
  if (exact !== undefined) return exact
  const prefix = DAY_PREFIX_RE.exec(line)
  return prefix ? DAY_BY_NAME.get(prefix[1]!.toLowerCase()) : undefined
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

type Block = {
  key: string; name: string; weekday: Weekday; startMin: number; durationMin: number; note?: string; icon?: string
}

export function parseRoutineText(text: string, library: Template[], style: TextImportStyle): RoutineTextResult {
  let name = ''
  let day: Weekday | null = null
  const blocks: Block[] = []
  const dropped: string[] = []
  // A note belongs to the block written just above it. Anything else in between
  // (a day line, a blank line, a code fence, chat) breaks the link: Claude often
  // ends a reply with "**Note:** I kept Sunday free", which is chat, not a note.
  let lastBlock: Block | null = null

  for (const raw of text.split(/\r?\n/)) {
    const note = NOTE_RE.exec(raw.trim())
    if (note) {
      if (lastBlock) lastBlock.note = lastBlock.note === undefined ? note[2]! : `${lastBlock.note}\n${note[2]!}`
      continue
    }

    const line = clean(raw)
    if (line === '') { lastBlock = null; continue }

    const named = ROUTINE_RE.exec(line)
    if (named) { name ||= named[1]!.trim(); lastBlock = null; continue }

    const weekday = dayOf(line)
    if (weekday !== undefined) { day = weekday; lastBlock = null; continue }

    const match = BLOCK_RE.exec(line)
    const start = match ? minutes(match[1]!, match[2]!, false) : null
    const end = match ? minutes(match[3]!, match[4]!, true) : null
    if (match && start !== null && end !== null && day !== null) {
      const written = match[5]!.trim()
      const iconMatch = ICON_SUFFIX_RE.exec(written)
      const activity = iconMatch ? written.slice(0, iconMatch.index).trim() : written
      const icon = iconMatch && style.isIcon(iconMatch[1]!) ? iconMatch[1]! : undefined
      lastBlock = {
        key: activityKey(activity),
        name: activity,
        ...(icon ? { icon } : {}),
        weekday: day,
        startMin: start,
        durationMin: end > start ? end - start : end + 1440 - start,
      }
      blocks.push(lastBlock)
    } else {
      lastBlock = null
      if (TIME_LIKE_RE.test(line) || TIME_RANGE_RE.test(line)) dropped.push(raw.trim())
    }
  }

  // After-midnight blocks are written under the next day; store them past
  // midnight of the night before, so they don't drag the day's start to 00:00.
  const evenings: Block[] = []
  for (const b of blocks) {
    if (b.startMin < NIGHT_END && b.startMin + b.durationMin <= NIGHT_END) {
      b.weekday = ((b.weekday + 6) % 7) as Weekday
      b.startMin += 1440
    } else {
      evenings.push(b)
    }
  }

  const byKey = new Map(library.map((t) => [activityKey(t.name), t]))
  const order: string[] = []
  for (const b of blocks) if (!order.includes(b.key)) order.push(b.key)

  const newActivities: string[] = []
  // Archived activities are out of sight, so their colors are free to reuse.
  const visibleColors = library.filter((t) => !t.archived && t.deletedAt === null).map((t) => t.color)
  const freshColors = pickColors(style.colors, visibleColors, order.filter((key) => !byKey.has(key)).length)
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
    const color = freshColors[newActivities.length]!
    newActivities.push(activityName)
    return {
      name: activityName, icon: mine.find((b) => b.icon)?.icon ?? style.iconFor(activityName), color,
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
      ...(b.note?.trim() ? { note: b.note.trim() } : {}),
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

  const dayStart = evenings.length
    ? Math.floor(Math.min(...evenings.map((b) => b.startMin)) / 60) * 60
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
    const block = `${format(start as Min)}-${format((start + i.durationMin) as Min)} ${name}`
    const notes = (i.note ?? '').split('\n').filter((l) => l.trim() !== '').map((l) => `Note: ${l}`)
    const line = [block, ...notes].join('\n')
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
