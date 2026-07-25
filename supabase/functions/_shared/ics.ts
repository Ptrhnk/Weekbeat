// Deno copy of src/data/ics.ts for the Edge Function. Keep in sync with the app
// version — same rules: weekly VEVENTs, TZID wall-clock (never UTC-Z), fixed
// Monday anchor, past-midnight → next calendar day.

type Routine = { name: string; timezone: string }
type Template = { name: string; icon: string }
type Instance = { id: string; templateId: string; weekday: number; startMin: number; durationMin: number; deletedAt: number | null }

const ANCHOR_UTC = Date.UTC(2024, 0, 1) // Monday 2024-01-01
const DAY_MS = 86_400_000

function icsLocalDateTime(dayOffset: number, minOfDay: number): string {
  const d = new Date(ANCHOR_UTC + dayOffset * DAY_MS)
  const y = d.getUTCFullYear()
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
  const da = String(d.getUTCDate()).padStart(2, '0')
  const hh = String(Math.floor(minOfDay / 60)).padStart(2, '0')
  const mm = String(minOfDay % 60).padStart(2, '0')
  return `${y}${mo}${da}T${hh}${mm}00`
}

function escapeText(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
}

function foldLine(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const parts: string[] = []
  let cur = ''
  let curBytes = 0
  for (const ch of line) {
    const chBytes = enc.encode(ch).length
    const limit = parts.length === 0 ? 75 : 74
    if (curBytes + chBytes > limit) { parts.push(cur); cur = ch; curBytes = chBytes }
    else { cur += ch; curBytes += chBytes }
  }
  if (cur) parts.push(cur)
  return parts.join('\r\n ')
}

function summary(t: Template): string {
  const isEmoji = /[^\x00-\x7F]/.test(t.icon)
  return isEmoji ? `${t.icon} ${t.name}` : t.name
}

function event(routine: Routine, i: Instance, t: Template): string {
  const endMin = i.startMin + i.durationMin
  const dtStart = icsLocalDateTime(i.weekday, i.startMin)
  const dtEnd = icsLocalDateTime(i.weekday + Math.floor(endMin / 1440), endMin % 1440)
  return [
    'BEGIN:VEVENT',
    foldLine(`UID:${i.id}@calendizer`),
    `DTSTART;TZID=${routine.timezone}:${dtStart}`,
    `DTEND;TZID=${routine.timezone}:${dtEnd}`,
    'RRULE:FREQ=WEEKLY',
    foldLine(`SUMMARY:${escapeText(summary(t))}`),
    'END:VEVENT',
  ].join('\r\n')
}

export function serializeRoutineICS(
  routine: Routine,
  instances: Instance[],
  templatesById: Map<string, Template>,
): string {
  const events = instances
    .filter((i) => i.deletedAt === null)
    .map((i) => {
      const t = templatesById.get(i.templateId)
      return t ? event(routine, i, t) : null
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
