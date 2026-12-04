import type { LogEntry } from '@/domain/types'

/** Enough history to coach from without burying the chat. */
const MAX_SESSIONS = 30

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-04" as "Fri 4 Dec 2026", read as a local calendar day. */
export function longDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const day = new Date(y, m - 1, d)
  return `${DAYS[day.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`
}

/** "2026-12-04" as "Fri 4 Dec": the date on a log entry's card. */
export function shortDate(date: string): string {
  return longDate(date).replace(/ \d{4}$/, '')
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * What the practice log's Copy for Claude hands a chat: the playbook and the
 * session notes, never audio (a chat can't play a pasted recording). Entries
 * arrive newest first.
 */
export function buildPracticeCopy(input: { name: string; playbook?: string; entries: LogEntry[] }): string {
  const { name } = input
  const sections = [`My practice log for ${name} in Weekbeat.`]
  if (input.playbook?.trim()) sections.push(`Playbook: ${name}\n${input.playbook.trim()}`)
  const sessions = input.entries.slice(0, MAX_SESSIONS).map((e) => [
    longDate(e.date),
    ...e.recordings.map((r) => `(recording, ${formatClock(r.durationSec)})`),
    ...(e.text ? [e.text] : []),
  ].join('\n'))
  if (sessions.length > 0) sections.push(['Sessions, newest first:', ...sessions].join('\n\n'))
  sections.push(
    'Review my sessions and coach me: what is improving, what to work on next. '
    + `If the playbook should change, write its whole new version under a line "Playbook: ${name}", `
    + 'so I can paste it into Weekbeat.',
  )
  return sections.join('\n\n')
}
