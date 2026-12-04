import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { seedIfEmpty } from './seed'
import { formatRoutineText, parseRoutineText, type TextImportStyle } from './routineText'
import type { Min, Routine, Template, Weekday } from '@/domain/types'

const style: TextImportStyle = {
  iconFor: () => 'circle', colors: ['#111111', '#222222'], isIcon: (n) => ['heart-pulse', 'guitar', 'run'].includes(n),
}

function template(name: string, extra: Partial<Template> = {}): Template {
  return {
    id: `t-${name}`, name, icon: 'dumbbell', color: '#F43F5E', defaultDurationMin: 60,
    archived: false, sortIndex: 0, updatedAt: 0, deletedAt: null, dirty: false, ...extra,
  }
}

const library = [template('Gym')]

/** Placements as readable tuples, so failures show what went wrong. */
function blocks(text: string, lib: Template[] = library) {
  const { file } = parseRoutineText(text, lib, style)
  return file.placements.map((p) => ({
    name: file.activities[p.activity]!.name, weekday: p.weekday, startMin: p.startMin, durationMin: p.durationMin,
  }))
}

describe('parseRoutineText', () => {
  it('reads name, days and blocks', () => {
    const text = 'Routine: Winter focus\nMon\n07:00-08:00 Gym\nTue\n09:00-09:30 Reading'
    expect(parseRoutineText(text, library, style).file.routine.name).toBe('Winter focus')
    expect(blocks(text)).toEqual([
      { name: 'Gym', weekday: 0, startMin: 420, durationMin: 60 },
      { name: 'Reading', weekday: 1, startMin: 540, durationMin: 30 },
    ])
  })

  it('accepts English and Czech day names', () => {
    const text = 'Monday:\n07:00-08:00 Gym\nwed\n07:00-08:00 Gym\nČt\n07:00-08:00 Gym\nneděle\n07:00-08:00 Gym'
    expect(blocks(text).map((b) => b.weekday)).toEqual([0, 2, 3, 6])
  })

  it('runs past midnight when end is not after start', () => {
    expect(blocks('Mon\n23:00-00:30 Reading')[0]).toMatchObject({ startMin: 1380, durationMin: 90 })
    expect(blocks('Mon\n22:00-24:00 X')[0]).toMatchObject({ startMin: 1320, durationMin: 120 })
  })

  it('reads markdown-dressed lines', () => {
    const text = [
      '**Routine:** Winter', '```', '## Monday', '- 07:00–08:00 Gym', '**Tue**', '* 08:00 - 09:00 Gym', '```',
    ].join('\n')
    const result = parseRoutineText(text, library, style)
    expect(result.file.routine.name).toBe('Winter')
    expect(blocks(text)).toEqual([
      { name: 'Gym', weekday: 0, startMin: 420, durationMin: 60 },
      { name: 'Gym', weekday: 1, startMin: 480, durationMin: 60 },
    ])
    expect(result.dropped).toEqual([])
  })

  it('ignores chatter and reports broken blocks', () => {
    const text = '06:00-07:00 Early\nHere is your week!\n\nMon\n7am Gym\n07:00 Gym\n08:00-09:00 Gym\nLet me know'
    const result = parseRoutineText(text, library, style)
    expect(result.dropped).toEqual(['06:00-07:00 Early', '7am Gym', '07:00 Gym'])
    expect(blocks(text)).toEqual([{ name: 'Gym', weekday: 0, startMin: 480, durationMin: 60 }])
  })

  it('does not report prose as dropped', () => {
    const result = parseRoutineText('Mon\n3 workouts a week keeps you fresh', library, style)
    expect(result.dropped).toEqual([])
    expect(result.file.placements).toEqual([])
  })

  it('reuses library activities by case-insensitive name', () => {
    const result = parseRoutineText('Mon\n07:00-08:30  gym \n09:00-10:00 Gym', library, style)
    expect(result.file.activities).toEqual([
      { name: 'Gym', icon: 'dumbbell', color: '#F43F5E', defaultDurationMin: 60, archived: false },
    ])
    expect(result.newActivities).toEqual([])
    expect(result.file.placements.map((p) => p.customDuration)).toEqual([true, false])
  })

  it('styles new activities', () => {
    const text = 'Mon\n07:00-07:30 Read\n08:00-08:30 Read\n09:00-10:00 Read\n10:00-10:30 Walk\n11:00-12:00 Walk'
    const result = parseRoutineText(text, library, style)
    expect(result.newActivities).toEqual(['Read', 'Walk'])
    expect(result.file.activities).toEqual([
      { name: 'Read', icon: 'circle', color: '#111111', defaultDurationMin: 30, archived: false },
      { name: 'Walk', icon: 'circle', color: '#222222', defaultDurationMin: 30, archived: false },
    ])
  })

  it('gives new activities the colors the library uses least', () => {
    const lib = [template('Gym', { color: '#111111' })]
    const { file } = parseRoutineText('Mon\n07:00-07:30 Read\n08:00-08:30 Walk', lib, style)
    expect(file.activities.map((a) => a.color)).toEqual(['#222222', '#111111'])
  })

  it('fits the day to the blocks', () => {
    const fit = (text: string) => {
      const { routine } = parseRoutineText(text, library, style).file
      return [routine.dayStart, routine.dayEnd]
    }
    expect(fit('Mon\n07:15-08:00 Gym\n22:00-23:30 Gym')).toEqual([420, 1440])
    expect(fit('Mon\n23:00-06:00 Sleep')).toEqual([1380, 1740])
    expect(fit('nothing here')).toEqual([540, 1470])
  })

  it('falls back to a name', () => {
    expect(parseRoutineText('Mon\n07:00-08:00 Gym', library, style).file.routine.name).toBe('From Claude')
  })

  it('counts overlaps', () => {
    expect(parseRoutineText('Mon\n07:00-08:00 Gym\n07:30-08:30 Run', library, style).overlaps).toBe(1)
    expect(parseRoutineText('Mon\n07:00-08:00 Gym\nTue\n07:30-08:30 Run', library, style).overlaps).toBe(0)
  })
})

describe('parseRoutineText — real replies (review fixes)', () => {
  it('reads numbered lists, plus bullets and table rows', () => {
    const text = 'Mon\n1. 07:00-08:00 Gym\n2) 09:00-10:00 Gym\n+ 11:00-12:00 Gym\n| 13:00-14:00 | Gym |\n|---|---|'
    expect(blocks(text).map((b) => b.startMin)).toEqual([420, 540, 660, 780])
  })

  it('reports a line with a time range anywhere in it', () => {
    const result = parseRoutineText('Mon\nThen 07:00-08:00 Gym', library, style)
    expect(result.dropped).toEqual(['Then 07:00-08:00 Gym'])
  })

  it('switches day on a day line that carries a note', () => {
    const text = 'Mon\n07:00-08:00 Gym\nTuesday (light day)\n09:00-10:00 Gym\n## Wednesday – rest\n10:00-11:00 Gym\nSo, here is the plan\n11:00-12:00 Gym'
    expect(blocks(text).map((b) => b.weekday)).toEqual([0, 1, 2, 2])
  })

  it('keeps #, _ and * inside activity names', () => {
    expect(blocks('Mon\n07:00-08:00 C# study\n08:00-09:00 self_care\n**09:00-10:00 Gym**').map((b) => b.name))
      .toEqual(['C# study', 'self_care', 'Gym'])
  })

  it('accepts a separator between the time and the name', () => {
    const text = 'Mon\n07:00 – 08:00 — Gym\n08:00-09:00: Gym\n09:00-10:00 | Gym'
    expect(blocks(text).map((b) => b.name)).toEqual(['Gym', 'Gym', 'Gym'])
  })

  it('drops a 12-hour range instead of reading pm as part of the name', () => {
    const result = parseRoutineText('Mon\n7:00-8:00 pm Gym', library, style)
    expect(result.file.placements).toEqual([])
    expect(result.dropped).toEqual(['7:00-8:00 pm Gym'])
  })

  it('files a block that starts after midnight under the night before', () => {
    const text = 'Mon\n07:00-08:00 Gym\nTue\n00:30-01:30 Gym'
    expect(blocks(text)).toEqual([
      { name: 'Gym', weekday: 0, startMin: 420, durationMin: 60 },
      { name: 'Gym', weekday: 0, startMin: 1470, durationMin: 60 },
    ])
    expect(parseRoutineText(text, library, style).file.routine.dayStart).toBe(420)
    expect(blocks('Mon\n00:30-01:30 Gym')[0]).toMatchObject({ weekday: 6, startMin: 1470 })
  })
})

describe('formatRoutineText', () => {
  const routine = { id: 'r', name: 'Week', deletedAt: null } as Routine
  const instance = (templateId: string, weekday: Weekday, startMin: number, durationMin: number) => ({
    id: `${templateId}-${weekday}-${startMin}`, routineId: 'r', templateId, weekday, startMin: startMin as Min,
    durationMin, customDuration: false, updatedAt: 0, deletedAt: null, dirty: false,
  })

  it('formats days in order and skips empty ones', () => {
    const text = formatRoutineText(routine, library, [
      instance('t-Gym', 2, 600, 60),
      instance('t-Gym', 0, 1380, 90),
      instance('t-Gym', 0, 420, 60),
      { ...instance('t-Gym', 1, 420, 60), deletedAt: 1 },
    ])
    expect(text).toBe('Routine: Week\nMon\n07:00-08:00 Gym\n23:00-00:30 Gym\nWed\n10:00-11:00 Gym')
  })

  it('writes a block that starts after midnight under the next day', () => {
    const text = formatRoutineText(routine, library, [instance('t-Gym', 6, 1470, 30)])
    expect(text).toBe('Routine: Week\nMon\n00:30-01:00 Gym')
  })
})

describe('round trip', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('round-trips a block stored past midnight exactly', () => {
    const routine = { id: 'r', name: 'Night', deletedAt: null } as Routine
    const night = {
      id: 'n', routineId: 'r', templateId: 't-Gym', weekday: 0 as Weekday, startMin: 1470 as Min,
      durationMin: 60, customDuration: false, updatedAt: 0, deletedAt: null, dirty: false,
    }
    const morning = { ...night, id: 'm', startMin: 420 as Min }
    const { file } = parseRoutineText(formatRoutineText(routine, library, [morning, night]), library, style)
    expect(file.placements.map((p) => [p.weekday, p.startMin])).toEqual([[0, 420], [0, 1470]])
    expect(file.routine.dayStart).toBe(420)
  })

  it('round-trips the seed routine', async () => {
    await seedIfEmpty()
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    const templates = (await db.templates.toArray()).filter((t) => t.deletedAt === null)
    const instances = (await db.instances.toArray()).filter((i) => i.routineId === routine.id && i.deletedAt === null)

    const result = parseRoutineText(formatRoutineText(routine, templates, instances), templates, style)
    const nameOf = new Map(templates.map((t) => [t.id, t.name]))
    const key = (name: string, weekday: number, start: number, duration: number) =>
      `${name}|${(weekday + Math.floor(start / 1440)) % 7}|${start % 1440}|${duration}`

    expect(result.newActivities).toEqual([])
    expect(result.file.placements.map((p) =>
      key(result.file.activities[p.activity]!.name, p.weekday, p.startMin, p.durationMin)).sort(),
    ).toEqual(instances.map((i) => key(nameOf.get(i.templateId)!, i.weekday, i.startMin, i.durationMin)).sort())
  })
})

describe('block notes', () => {
  const notes = (text: string) => parseRoutineText(text, library, style).file.placements.map((p) => p.note)

  it('attaches Note lines to the block above', () => {
    expect(notes('Mon\n07:00-08:00 Gym\nNote: scales in G\nNote: https://ex.com/a\n08:30-09:00 Reading'))
      .toEqual(['scales in G\nhttps://ex.com/a', undefined])
  })

  it('reads markdown-dressed note lines', () => {
    expect(notes('Mon\n07:00-08:00 Gym\n- **Note:** legs\n> notes: core')).toEqual(['legs\ncore'])
  })

  it('keeps bold inside the note text', () => {
    expect(notes('Mon\n07:00-08:00 Gym\nNote: **legs** day\n**Note**: core\n__Note:__ arms'))
      .toEqual(['**legs** day\ncore\narms'])
  })

  it('keeps closing chat out of the last note', () => {
    expect(notes('```\nMon\n07:00-08:00 Gym\n```\n\n**Note:** I kept Sunday free.')).toEqual([undefined])
    expect(notes('Mon\n07:00-08:00 Gym\n\nNote: I kept Sunday free.')).toEqual([undefined])
    expect(notes('Mon\n07:00-08:00 Gym\nThat is the plan.\nNote: rest well')).toEqual([undefined])
  })

  it('keeps URLs intact', () => {
    expect(notes('Mon\n07:00-08:00 Gym\nNote: https://ex.com/a__b_c')).toEqual(['https://ex.com/a__b_c'])
  })

  it('skips a note with no block above it in the day', () => {
    const text = 'Mon\n07:00-08:00 Gym\nTue\nNote: orphan\n09:00-10:00 Gym'
    expect(notes(text)).toEqual([undefined, undefined])
    expect(parseRoutineText(text, library, style).dropped).toEqual([])
  })

  it('reads a time inside a note as text', () => {
    const text = 'Mon\n07:00-08:00 Gym\nNote: 07:00-07:10 warm-up'
    expect(notes(text)).toEqual(['07:00-07:10 warm-up'])
    expect(parseRoutineText(text, library, style).dropped).toEqual([])
  })

  it('formatRoutineText writes notes back', () => {
    const routine = { id: 'r', name: 'Week', deletedAt: null } as Routine
    const gym = {
      id: 'i', routineId: 'r', templateId: 't-Gym', weekday: 0 as Weekday, startMin: 420 as Min,
      durationMin: 60, customDuration: false, updatedAt: 0, deletedAt: null, dirty: false, note: 'a\nb',
    }
    const text = formatRoutineText(routine, library, [gym])
    expect(text).toContain('07:00-08:00 Gym\nNote: a\nNote: b')
    expect(notes(text)).toEqual(['a\nb'])
  })
})

describe('icons in brackets', () => {
  const parsed = (text: string) => parseRoutineText(text, library, style).file

  it('uses a known icon for a new activity and keeps it out of the name', () => {
    const file = parsed('Mon\n07:00-07:45 Cardio [heart-pulse]\n08:00-08:45 Cardio')
    expect(file.activities).toHaveLength(1)
    expect(file.activities[0]).toMatchObject({ name: 'Cardio', icon: 'heart-pulse' })
  })

  it('drops an unknown icon and falls back to the guess', () => {
    expect(parsed('Mon\n07:00-07:45 Cardio [cardio-x]').activities[0]).toMatchObject({ name: 'Cardio', icon: 'circle' })
  })

  it('keeps the library icon for an activity that exists', () => {
    const file = parsed('Mon\n07:00-08:00 Gym [run]')
    expect(file.activities[0]).toMatchObject({ name: 'Gym', icon: 'dumbbell' })
  })

  it('leaves brackets that are not an icon slug in the name', () => {
    expect(parsed('Mon\n07:00-08:00 Study [Math 2]').activities[0]!.name).toBe('Study [Math 2]')
  })
})

describe('parseRoutineText with a playbook after the routine', () => {
  it('ignores the playbook section: no extra blocks, no notes, nothing dropped', () => {
    const text = [
      'Routine: W',
      'Mon',
      '20:00-20:30 Muted interview',
      '',
      'Playbook: Muted interview',
      'Start with short clips.',
      '## Level 1',
      '- **Hot Ones**: relaxed to struggling.',
      '1. Watch 2-3 minutes muted.',
      'Note: this is part of the playbook, not a block note.',
    ].join('\n')
    const result = parseRoutineText(text, [], style)
    expect(result.file.placements).toHaveLength(1)
    expect(result.file.placements[0]!.note).toBeUndefined()
    expect(result.dropped).toEqual([])
  })
})
