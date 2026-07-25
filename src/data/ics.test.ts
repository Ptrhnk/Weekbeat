import { describe, expect, it } from 'vitest'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { serializeRoutineICS } from './ics'

function routine(over: Partial<Routine> = {}): Routine {
  return {
    id: 'r1', name: 'Default', timezone: 'Europe/Prague', dayStart: 480 as Min, dayEnd: 1440 as Min,
    dayOverrides: {}, suggesterMode: 'tap-slot', iconStyle: 'color', publicToken: 'tok',
    isActive: true, updatedAt: 1, deletedAt: null, dirty: false, ...over,
  }
}

function template(over: Partial<Template> & { id: string }): Template {
  return {
    name: 'Walk', icon: '🚶', color: '#000', defaultDurationMin: 30, archived: false,
    sortIndex: 0, updatedAt: 1, deletedAt: null, dirty: false, ...over,
  }
}

function inst(o: {
  id: string; templateId: string; weekday: Weekday; startMin: number; durationMin: number; deletedAt?: number | null
}): Instance {
  return {
    id: o.id, routineId: 'r1', templateId: o.templateId, weekday: o.weekday,
    startMin: o.startMin as Min, durationMin: o.durationMin,
    customDuration: false, pinned: false, updatedAt: 1, deletedAt: o.deletedAt ?? null, dirty: false,
  }
}

const templates = new Map<string, Template>([
  ['walk', template({ id: 'walk', name: 'Wake up / walk', icon: '🚶' })],
  ['work', template({ id: 'work', name: 'Work', icon: 'briefcase' })], // mono icon name
])

describe('serializeRoutineICS', () => {
  it('wraps events in a VCALENDAR', () => {
    const ics = serializeRoutineICS(routine(), [], templates)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true)
    expect(ics).toContain('VERSION:2.0')
    expect(ics).toContain('\r\n') // CRLF line endings
  })

  it('emits one wall-clock, TZID-anchored VEVENT per instance — never UTC', () => {
    const ics = serializeRoutineICS(routine(), [
      inst({ id: 'a', templateId: 'walk', weekday: 0 as Weekday, startMin: 510, durationMin: 30 }), // Mon 08:30
    ], templates)

    expect(ics).toContain('DTSTART;TZID=Europe/Prague:20240101T083000')
    expect(ics).toContain('DTEND;TZID=Europe/Prague:20240101T090000')
    expect(ics).toContain('RRULE:FREQ=WEEKLY')
    expect(ics).toContain('SUMMARY:🚶 Wake up / walk')
    // No occurrence uses a UTC (Z) anchor — the DST guarantee.
    expect(/DT(START|END)[^\r\n]*Z\r\n/.test(ics)).toBe(false)
  })

  it('anchors each weekday to the right date after the Monday anchor', () => {
    const ics = serializeRoutineICS(routine(), [
      inst({ id: 'w', templateId: 'walk', weekday: 2 as Weekday, startMin: 540, durationMin: 60 }), // Wed 09:00
    ], templates)
    expect(ics).toContain('DTSTART;TZID=Europe/Prague:20240103T090000') // 2024-01-03 is the Wednesday
  })

  it('ends a past-midnight block on the following calendar day', () => {
    const ics = serializeRoutineICS(routine(), [
      inst({ id: 'late', templateId: 'walk', weekday: 0 as Weekday, startMin: 1380, durationMin: 120 }), // Mon 23:00 → 01:00
      inst({ id: 'work', templateId: 'work', weekday: 0 as Weekday, startMin: 1200, durationMin: 240 }), // Mon 20:00 → 24:00
    ], templates)
    expect(ics).toContain('DTSTART;TZID=Europe/Prague:20240101T230000')
    expect(ics).toContain('DTEND;TZID=Europe/Prague:20240102T010000') // next day 01:00
    expect(ics).toContain('DTEND;TZID=Europe/Prague:20240102T000000') // 24:00 → next-day midnight
  })

  it('titles with the emoji, but not a monochrome icon name', () => {
    const ics = serializeRoutineICS(routine(), [
      inst({ id: 'work', templateId: 'work', weekday: 1 as Weekday, startMin: 600, durationMin: 60 }),
    ], templates)
    expect(ics).toContain('SUMMARY:Work') // 'briefcase' name is not prepended
    expect(ics).not.toContain('SUMMARY:briefcase Work')
  })

  it('skips deleted instances and ones whose template is gone', () => {
    const ics = serializeRoutineICS(routine(), [
      inst({ id: 'del', templateId: 'walk', weekday: 0 as Weekday, startMin: 510, durationMin: 30, deletedAt: 123 }),
      inst({ id: 'orphan', templateId: 'missing', weekday: 0 as Weekday, startMin: 600, durationMin: 30 }),
    ], templates)
    expect(ics).not.toContain('BEGIN:VEVENT')
  })

  it('escapes commas in the summary', () => {
    const tmpl = new Map<string, Template>([['x', template({ id: 'x', name: 'Eat, then rest', icon: '🍽️' })]])
    const ics = serializeRoutineICS(routine(), [
      inst({ id: 'e', templateId: 'x', weekday: 0 as Weekday, startMin: 600, durationMin: 30 }),
    ], tmpl)
    expect(ics).toContain('SUMMARY:🍽️ Eat\\, then rest')
  })
})
