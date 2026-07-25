import type { Instance, Routine, Template } from '@/domain/types'

/**
 * Serialise a routine to an iCalendar (`.ics`) feed — one weekly `VEVENT` per
 * live instance (spec §9). Times are emitted **wall-clock local, TZID-anchored,
 * never UTC**: a `Z`-suffixed anchor would shift the whole week by an hour on the
 * last Sunday of October. With `FREQ=WEEKLY` the client re-resolves the offset per
 * occurrence, so a block defined at 08:30 stays at 08:30 local across DST — which
 * is the whole point of the wall-clock data model.
 *
 * Only the string form is produced here; there is no timezone math, because the
 * TZID name (an IANA zone) is what the calendar client resolves. VTIMEZONE blocks
 * are intentionally omitted: a correct one needs a tz-rule source, and Apple/Google
 * resolve the TZID name without it.
 */

// A fixed Monday (2024-01-01 is a Monday) as the recurrence anchor. The exact week
// is irrelevant for FREQ=WEEKLY — only the weekday and wall time matter — so a
// stable constant avoids depending on any per-routine creation date.
const ANCHOR_UTC = Date.UTC(2024, 0, 1)
const DAY_MS = 86_400_000

/** `YYYYMMDDTHHMMSS` for `dayOffset` days after the anchor Monday, at `minOfDay`. */
function icsLocalDateTime(dayOffset: number, minOfDay: number): string {
  const d = new Date(ANCHOR_UTC + dayOffset * DAY_MS)
  const y = d.getUTCFullYear()
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
  const da = String(d.getUTCDate()).padStart(2, '0')
  const hh = String(Math.floor(minOfDay / 60)).padStart(2, '0')
  const mm = String(minOfDay % 60).padStart(2, '0')
  return `${y}${mo}${da}T${hh}${mm}00`
}

/** RFC 5545 TEXT escaping: backslash, semicolon, comma, newline. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

/** Fold a content line to ≤75 octets, continuations prefixed with one space. */
function foldLine(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const parts: string[] = []
  let cur = ''
  let curBytes = 0
  for (const ch of line) {
    const chBytes = enc.encode(ch).length
    // 75 for the first segment; 74 after, because a leading space is added.
    const limit = parts.length === 0 ? 75 : 74
    if (curBytes + chBytes > limit) {
      parts.push(cur)
      cur = ch
      curBytes = chBytes
    } else {
      cur += ch
      curBytes += chBytes
    }
  }
  if (cur) parts.push(cur)
  return parts.join('\r\n ')
}

/** Show the emoji in the title, but not a monochrome icon's Lucide/Tabler name. */
function summary(template: Template): string {
  const isEmoji = /[^\x00-\x7F]/.test(template.icon)
  return isEmoji ? `${template.icon} ${template.name}` : template.name
}

function event(routine: Routine, instance: Instance, template: Template): string {
  const endMin = instance.startMin + instance.durationMin
  const dtStart = icsLocalDateTime(instance.weekday, instance.startMin)
  // A block past midnight ends on the following calendar day(s); pure wall-clock
  // carry, since the strings are local and the client resolves the offset.
  const dtEnd = icsLocalDateTime(instance.weekday + Math.floor(endMin / 1440), endMin % 1440)
  const tz = routine.timezone
  return [
    'BEGIN:VEVENT',
    foldLine(`UID:${instance.id}@calendizer`),
    `DTSTART;TZID=${tz}:${dtStart}`,
    `DTEND;TZID=${tz}:${dtEnd}`,
    'RRULE:FREQ=WEEKLY',
    foldLine(`SUMMARY:${escapeText(summary(template))}`),
    'END:VEVENT',
  ].join('\r\n')
}

/** The full `VCALENDAR` string for a routine's live instances. */
export function serializeRoutineICS(
  routine: Routine,
  instances: Instance[],
  templatesById: Map<string, Template>,
): string {
  const events = instances
    .filter((i) => i.deletedAt === null)
    .map((i) => {
      const template = templatesById.get(i.templateId)
      return template ? event(routine, i, template) : null
    })
    .filter((e): e is string => e !== null)

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//calendizer//routine//EN',
    'CALSCALE:GREGORIAN',
    foldLine(`X-WR-CALNAME:${escapeText(routine.name)}`),
    `X-WR-TIMEZONE:${routine.timezone}`,
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
