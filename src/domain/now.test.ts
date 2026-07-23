import { describe, expect, it } from 'vitest'
import { currentAndNext, localNow } from './now'
import type { Instance, Min, Weekday } from './types'

function inst(id: string, weekday: number, startMin: number, durationMin: number): Instance {
  return {
    id, routineId: 'r1', templateId: 't1', weekday: weekday as Weekday,
    startMin: startMin as Min, durationMin,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
  }
}

describe('currentAndNext', () => {
  const week = [
    inst('mon-work', 0, 1200, 240),  // Mon 20:00 → 24:00
    inst('tue-wake', 1, 510, 30),    // Tue 08:30 → 09:00
    inst('tue-piano', 1, 600, 60),   // Tue 10:00 → 11:00
  ]

  it('finds the instance containing the current minute', () => {
    const result = currentAndNext(week, 1 as Weekday, 520 as Min)
    expect(result.current?.id).toBe('tue-wake')
    expect(result.remainingMin).toBe(20)
  })

  it('reports the next instance later the same day', () => {
    const result = currentAndNext(week, 1 as Weekday, 520 as Min)
    expect(result.next?.id).toBe('tue-piano')
  })

  it('returns no current instance in a gap', () => {
    const result = currentAndNext(week, 1 as Weekday, 570 as Min)
    expect(result.current).toBeUndefined()
    expect(result.next?.id).toBe('tue-piano')
  })

  it('keeps yesterday\'s spillover current after midnight', () => {
    // 00:30 Tuesday: Monday's 20:00 + 4h block runs to 24:00, so it has just ended.
    expect(currentAndNext(week, 2 as Weekday, 30 as Min).current).toBeUndefined()

    const longer = [inst('mon-late', 0, 1380, 180)] // Mon 23:00 → 02:00
    const result = currentAndNext(longer, 1 as Weekday, 30 as Min)
    expect(result.current?.id).toBe('mon-late')
    expect(result.remainingMin).toBe(90)
  })

  it('wraps from Sunday back to Monday when looking at the previous day', () => {
    const sunday = [inst('sun-late', 6, 1380, 180)] // Ne 23:00 → 02:00
    expect(currentAndNext(sunday, 0 as Weekday, 30 as Min).current?.id).toBe('sun-late')
  })

  it('ignores soft-deleted instances', () => {
    const deleted = [{ ...inst('x', 1, 510, 30), deletedAt: 5 }]
    expect(currentAndNext(deleted, 1 as Weekday, 520 as Min).current).toBeUndefined()
  })
})

describe('localNow', () => {
  it('converts an instant to a Monday-zero weekday and minute in a zone', () => {
    // 2026-07-22 is a Wednesday. 18:30 UTC is 20:30 in Prague (CEST, UTC+2).
    const at = new Date('2026-07-22T18:30:00Z')
    expect(localNow('Europe/Prague', at)).toEqual({ weekday: 2, nowMin: 1230 })
  })

  it('handles the Sunday-to-Monday index shift', () => {
    // 2026-07-26 is a Sunday.
    const at = new Date('2026-07-26T10:00:00Z')
    expect(localNow('Europe/Prague', at).weekday).toBe(6)
  })
})
