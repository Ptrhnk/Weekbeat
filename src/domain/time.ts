import type { Min } from './types'

export const SLOT = 30
export const MINUTES_PER_DAY = 1440
/** 29:00 — the latest a routine's day may end. */
export const MAX_DAY_END = 1740

const TIME_RE = /^(\d{1,2}):(\d{2})$/

/** Parse an "HH:MM" string. One of only three places strings are permitted. */
export function parse(hhmm: string): Min {
  const match = TIME_RE.exec(hhmm)
  if (!match) throw new Error(`invalid time: ${hhmm}`)
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) throw new Error(`invalid time: ${hhmm}`)
  return (hours * 60 + minutes) as Min
}

/** Render for display. Values past 1440 wrap: 1470 → "00:30". */
export function format(t: Min): string {
  const hours = Math.floor(t / 60) % 24
  const minutes = t % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/** Round an arbitrary value (e.g. a pixel-derived offset) onto the 30-minute grid. */
export function snap(t: number): Min {
  return Math.max(0, Math.round(t / SLOT) * SLOT) as Min
}

export function add(t: Min, delta: number): Min {
  return (t + delta) as Min
}
