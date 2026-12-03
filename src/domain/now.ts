import { MINUTES_PER_DAY } from './time'
import type { Instance, Min, Weekday } from './types'

export type NowState = {
  current: Instance | undefined
  next: Instance | undefined
  /** Minutes left in `current`, or 0 when nothing is current. */
  remainingMin: number
}

/**
 * The zone this device is set to. "Now" is always shown in it, so the app
 * agrees with the clock on the screen wherever the routine was first made.
 */
export function deviceTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/**
 * Resolve an instant into this app's weekday index and minute-of-day for a
 * given IANA zone. `Intl` is used rather than raw `Date` getters so the result
 * follows the routine's zone, not the host's.
 */
export function localNow(timezone: string, at: Date = new Date()): { weekday: Weekday; nowMin: Min } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(at)

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''

  // Intl reports Sunday-first names; this app indexes Monday as 0.
  const order: Record<string, Weekday> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
  const weekday = order[lookup('weekday')] ?? 0
  const nowMin = (Number(lookup('hour')) * 60 + Number(lookup('minute'))) as Min

  return { weekday, nowMin }
}

/**
 * What is happening now and what is next.
 * The second clause of `isCurrent` covers an instance that started yesterday and
 * spills past midnight — possible because an instance never wraps columns.
 */
export function currentAndNext(instances: Instance[], weekday: Weekday, nowMin: Min): NowState {
  const live = instances.filter((i) => i.deletedAt === null)
  const yesterday = ((weekday + 6) % 7) as Weekday

  const current = live.find((i) => {
    if (i.weekday === weekday) {
      return i.startMin <= nowMin && nowMin < i.startMin + i.durationMin
    }
    if (i.weekday === yesterday) {
      const shifted = nowMin + MINUTES_PER_DAY
      return i.startMin <= shifted && shifted < i.startMin + i.durationMin
    }
    return false
  })

  const next = live
    .filter((i) => i.weekday === weekday && i.startMin > nowMin)
    .sort((a, b) => a.startMin - b.startMin)[0]

  const remainingMin = current
    ? (current.weekday === weekday
        ? current.startMin + current.durationMin - nowMin
        : current.startMin + current.durationMin - (nowMin + MINUTES_PER_DAY))
    : 0

  return { current, next, remainingMin }
}
