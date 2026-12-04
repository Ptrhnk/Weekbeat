import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import * as repo from './repo'
import {
  ROUTINE_FILE_FORMAT, RoutineFileError, parseRoutineFile, routineFileName,
} from './routineFile'
import { seedIfEmpty } from './seed'
import type { Min, Weekday } from '@/domain/types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

/** Round-trips through the text form, the way a real export/import does. */
async function roundTrip(routineId: string) {
  const file = await repo.exportRoutineFile(routineId)
  return parseRoutineFile(JSON.stringify(file))
}

describe('serializeRoutineFile', () => {
  it('carries only the activities the routine places', async () => {
    await seedIfEmpty()
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    await repo.createTemplate({ name: 'Unplaced', icon: 'circle', color: '#fff', defaultDurationMin: 30 })

    const file = await repo.exportRoutineFile(routine.id)
    expect(file.activities.map((a) => a.name)).not.toContain('Unplaced')
    expect(file.placements).toHaveLength(66)
    // Every placement points at an activity that travelled with it.
    for (const p of file.placements) expect(file.activities[p.activity]).toBeDefined()
  })

  it('leaves ids, tokens and sync state out of the file', async () => {
    await seedIfEmpty()
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    const text = JSON.stringify(await repo.exportRoutineFile(routine.id))
    expect(text).not.toContain(routine.id)
    expect(text).not.toContain(routine.publicToken)
    expect(text).not.toContain('dirty')
  })

  it('drops placements whose activity is gone from the library', async () => {
    const routine = await repo.createRoutine({ name: 'Week' })
    const template = await repo.createTemplate({ name: 'Run', icon: 'circle', color: '#fff', defaultDurationMin: 30 })
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    expect(instance).toBeDefined()

    await db.templates.delete(template.id) // hard gone, not tombstoned
    const file = await repo.exportRoutineFile(routine.id)
    expect(file.placements).toHaveLength(0)
    expect(file.activities).toHaveLength(0)
  })
})

describe('parseRoutineFile', () => {
  const valid = {
    format: ROUTINE_FILE_FORMAT,
    version: 1,
    exportedAt: '2026-07-28T00:00:00.000Z',
    routine: { name: 'Week', timezone: 'Europe/Prague', dayStart: 540, dayEnd: 1470, dayOverrides: {}, suggesterMode: 'tap-slot', season: 'summer' },
    activities: [{ name: 'Run', icon: 'circle', color: '#fff', defaultDurationMin: 30, archived: false }],
    placements: [{ activity: 0, weekday: 1, startMin: 600, durationMin: 60, customDuration: true }],
  }

  it('accepts a file it wrote', () => {
    const parsed = parseRoutineFile(JSON.stringify(valid))
    expect(parsed.routine.name).toBe('Week')
    expect(parsed.placements[0]!.durationMin).toBe(60)
  })

  it('rejects text that is not JSON', () => {
    expect(() => parseRoutineFile('nope')).toThrow(RoutineFileError)
    expect(() => parseRoutineFile('nope')).toThrow(/not JSON/)
  })

  it('rejects another app\'s JSON', () => {
    expect(() => parseRoutineFile('{"format":"something.else"}')).toThrow(/not a Weekbeat routine/)
  })

  it('rejects a format from a newer version rather than guessing at it', () => {
    expect(() => parseRoutineFile(JSON.stringify({ ...valid, version: 99 })))
      .toThrow(/newer version/)
  })

  it('rejects a file with no routine name', () => {
    expect(() => parseRoutineFile(JSON.stringify({ ...valid, routine: { ...valid.routine, name: '  ' } })))
      .toThrow(/no name/)
  })

  it('drops a placement pointing past the end of the activities', () => {
    const parsed = parseRoutineFile(JSON.stringify({
      ...valid,
      placements: [...valid.placements, { activity: 7, weekday: 1, startMin: 600, durationMin: 30 }],
    }))
    expect(parsed.placements).toHaveLength(1)
  })

  it('drops a placement on a weekday that does not exist', () => {
    const parsed = parseRoutineFile(JSON.stringify({
      ...valid,
      placements: [{ activity: 0, weekday: 9, startMin: 600, durationMin: 30 }],
    }))
    expect(parsed.placements).toHaveLength(0)
  })

  it('fills in what a hand-edited file left out', () => {
    const parsed = parseRoutineFile(JSON.stringify({
      format: ROUTINE_FILE_FORMAT,
      version: 1,
      routine: { name: 'Bare' },
      activities: [{ name: 'Run' }],
      placements: [{ activity: 0, weekday: 0, startMin: 540, durationMin: 30 }],
    }))
    expect(parsed.routine.dayStart).toBe(540)
    expect(parsed.routine.suggesterMode).toBe('tap-slot')
    expect(parsed.routine.season).toBeUndefined()
    expect(parsed.activities[0]!.defaultDurationMin).toBe(30)
    expect(parsed.activities[0]!.archived).toBe(false)
  })
})

describe('routineFileName', () => {
  it('keeps the routine name and marks the file as ours', () => {
    expect(routineFileName('Summer 2026')).toBe('Summer 2026.weekbeat.json')
  })

  it('strips characters a filesystem would refuse', () => {
    expect(routineFileName('Su/mm:er?')).toBe('Su-mm-er-.weekbeat.json')
  })

  it('falls back when the name is empty', () => {
    expect(routineFileName('   ')).toBe('routine.weekbeat.json')
  })
})

describe('importRoutineFile', () => {
  it('restores a routine that survives a round trip', async () => {
    await seedIfEmpty()
    const source = (await db.routines.toArray()).find((r) => r.isActive)!
    const file = await roundTrip(source.id)

    const result = await repo.importRoutineFile(file)
    expect(result.placements).toBe(66)
    // Same library: every activity matched by name, none added.
    expect(result.added).toBe(0)
    expect(result.merged).toBe(file.activities.length)

    const instances = await db.instances.where('routineId').equals(result.routine.id).toArray()
    expect(instances).toHaveLength(66)
    expect(result.routine.dayStart).toBe(source.dayStart)
    expect(result.routine.dayEnd).toBe(source.dayEnd)
  })

  it('creates the activities a fresh library has never seen', async () => {
    await seedIfEmpty()
    const source = (await db.routines.toArray()).find((r) => r.isActive)!
    const file = await roundTrip(source.id)

    await db.delete()
    await db.open()
    const result = await repo.importRoutineFile(file)
    expect(result.merged).toBe(0)
    expect(result.added).toBe(file.activities.length)
    expect(await db.templates.count()).toBe(file.activities.length)
  })

  it('matches activities by name, ignoring case and padding', async () => {
    await repo.createTemplate({ name: 'Run', icon: 'flame', color: '#f00', defaultDurationMin: 45 })
    const result = await repo.importRoutineFile(parseRoutineFile(JSON.stringify({
      format: ROUTINE_FILE_FORMAT, version: 1, routine: { name: 'Week' },
      activities: [{ name: '  rUn ' }],
      placements: [{ activity: 0, weekday: 0, startMin: 540, durationMin: 30 }],
    })))

    expect(result.merged).toBe(1)
    expect(result.added).toBe(0)
    expect(await db.templates.count()).toBe(1)
    // The library's own colour and default length win over the file's.
    const [template] = await db.templates.toArray()
    expect(template!.defaultDurationMin).toBe(45)
  })

  it('lands one activity when the file names the same one twice', async () => {
    const result = await repo.importRoutineFile(parseRoutineFile(JSON.stringify({
      format: ROUTINE_FILE_FORMAT, version: 1, routine: { name: 'Week' },
      activities: [{ name: 'Run' }, { name: 'run' }],
      placements: [
        { activity: 0, weekday: 0, startMin: 540, durationMin: 30 },
        { activity: 1, weekday: 1, startMin: 540, durationMin: 30 },
      ],
    })))

    expect(result.added).toBe(1)
    expect(await db.templates.count()).toBe(1)
    const instances = await db.instances.where('routineId').equals(result.routine.id).toArray()
    expect(new Set(instances.map((i) => i.templateId)).size).toBe(1)
  })

  it('never overwrites: importing twice leaves two routines, suffixed', async () => {
    await seedIfEmpty()
    const source = (await db.routines.toArray()).find((r) => r.isActive)!
    const file = await roundTrip(source.id)

    const first = await repo.importRoutineFile(file)
    const second = await repo.importRoutineFile(file)
    expect(first.routine.name).toBe(`${source.name} (2)`)
    expect(second.routine.name).toBe(`${source.name} (3)`)
    expect(first.routine.id).not.toBe(source.id)
  })

  it('switches to the imported routine and gives it its own share token', async () => {
    await seedIfEmpty()
    const source = (await db.routines.toArray()).find((r) => r.isActive)!
    const result = await repo.importRoutineFile(await roundTrip(source.id))

    const routines = await db.routines.toArray()
    expect(routines.filter((r) => r.isActive).map((r) => r.id)).toEqual([result.routine.id])
    expect(result.routine.publicToken).not.toBe(source.publicToken)
    expect(result.routine.dirty).toBe(true) // sync picks it up
  })

  it('keeps an archived activity archived so its placements still open', async () => {
    const result = await repo.importRoutineFile(parseRoutineFile(JSON.stringify({
      format: ROUTINE_FILE_FORMAT, version: 1, routine: { name: 'Week' },
      activities: [{ name: 'Chess study', archived: true }],
      placements: [{ activity: 0, weekday: 0, startMin: 540, durationMin: 30 }],
    })))

    const [template] = await db.templates.toArray()
    expect(template!.archived).toBe(true)
    expect(result.placements).toBe(1)
  })
})

describe('block notes in the file', () => {
  it('round-trips a placement note', async () => {
    await seedIfEmpty()
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    const noted = (await db.instances.toArray()).find((i) => i.routineId === routine.id)!
    await repo.setInstanceNote(noted.id, 'scales\nhttps://ex.com/a__b')
    const parsed = await roundTrip(routine.id)
    const withNote = parsed.placements.filter((p) => 'note' in p)
    expect(withNote).toHaveLength(1)
    expect(withNote[0]!.note).toBe('scales\nhttps://ex.com/a__b')
  })

  it('ignores a non-string note', () => {
    const text = JSON.stringify({
      format: ROUTINE_FILE_FORMAT, version: 1, exportedAt: '',
      routine: { name: 'Week' },
      activities: [{ name: 'Run' }],
      placements: [{ activity: 0, weekday: 1, startMin: 600, durationMin: 60, note: 42 }],
    })
    expect('note' in parseRoutineFile(text).placements[0]!).toBe(false)
  })

  it('import keeps notes', async () => {
    const text = JSON.stringify({
      format: ROUTINE_FILE_FORMAT, version: 1, exportedAt: '',
      routine: { name: 'Week' },
      activities: [{ name: 'Run' }],
      placements: [
        { activity: 0, weekday: 1, startMin: 600, durationMin: 60, note: 'https://ex.com' },
        { activity: 0, weekday: 2, startMin: 600, durationMin: 60 },
      ],
    })
    const { routine } = await repo.importRoutineFile(parseRoutineFile(text))
    const notes = (await db.instances.toArray())
      .filter((i) => i.routineId === routine.id)
      .sort((a, b) => a.weekday - b.weekday)
      .map((i) => i.note)
    expect(notes).toEqual(['https://ex.com', undefined])
  })
})

describe('activity playbook in the file', () => {
  it('round-trips and lands on a newly created activity', async () => {
    const routine = await repo.createRoutine({ name: 'P', timezone: 'Europe/Prague' })
    const t = await repo.createTemplate({ name: 'Muted interview', icon: 'film', color: '#fff', defaultDurationMin: 30 })
    await repo.updateTemplate(t.id, { playbook: 'Level 1: Hot Ones' })
    await repo.addInstance({ routineId: routine.id, templateId: t.id, weekday: 0 as Weekday, startMin: 600 as Min })
    const file = await roundTrip(routine.id)
    expect(file.activities[0]!.playbook).toBe('Level 1: Hot Ones')

    await db.delete(); await db.open()
    const { routine: imported } = await repo.importRoutineFile(file)
    const inst = (await db.instances.toArray()).find((i) => i.routineId === imported.id)!
    expect((await db.templates.get(inst.templateId))!.playbook).toBe('Level 1: Hot Ones')
  })
})
