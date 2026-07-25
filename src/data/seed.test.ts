import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { seedIfEmpty } from './seed'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('seedIfEmpty', () => {
  it('creates the routine and library', async () => {
    await seedIfEmpty()
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(22)
    const routine = (await db.routines.toArray())[0]!
    expect(routine.isActive).toBe(true)
    expect(routine.name).toBe('Summer 2026')
    expect(routine.season).toBe('summer')
    expect(routine.iconStyle).toBe('mono')
    expect(routine.dayStart).toBe(540)  // 09:00
    expect(routine.dayEnd).toBe(1470)   // 00:30
  })

  it('stacks the morning on all seven days', async () => {
    await seedIfEmpty()
    const byName = new Map((await db.templates.toArray()).map((t) => [t.name, t.id]))
    const instances = await db.instances.toArray()
    const startsOf = (name: string) =>
      instances.filter((i) => i.templateId === byName.get(name)).map((i) => i.startMin)

    expect(startsOf('Wake up / walk')).toEqual(Array(7).fill(540))
    expect(startsOf('Breakfast')).toEqual(Array(7).fill(570))
    // Hygiene also has a lone Saturday afternoon slot on top of the morning one.
    expect(startsOf('Hygiene').filter((s) => s === 600)).toHaveLength(7)
  })

  it('carries the archived activities, which stay out of the palette', async () => {
    await seedIfEmpty()
    const archived = (await db.templates.toArray()).filter((t) => t.archived).map((t) => t.name)
    expect(archived.sort()).toEqual(['Chess study', 'Kardio / sprcha', 'PT lesson'])
  })

  it('marks an instance customised only when its length differs from its template', async () => {
    await seedIfEmpty()
    const templates = await db.templates.toArray()
    const byId = new Map(templates.map((t) => [t.id, t]))
    const instances = await db.instances.toArray()

    for (const i of instances) {
      const template = byId.get(i.templateId)!
      expect(i.customDuration).toBe(i.durationMin !== template.defaultDurationMin)
    }

    // Work is a 120-minute template placed at four different lengths, so the
    // fixture actually exercises both sides of that.
    const workLengths = new Set(
      instances.filter((i) => i.templateId === byId.get(i.templateId)!.id
        && byId.get(i.templateId)!.name === 'Work').map((i) => i.durationMin),
    )
    expect(workLengths.size).toBeGreaterThan(1)
  })

  it('keeps every instance inside the day', async () => {
    await seedIfEmpty()
    const routine = (await db.routines.toArray())[0]!
    const instances = await db.instances.toArray()
    expect(instances.every((i) => i.startMin >= routine.dayStart)).toBe(true)
    expect(instances.every((i) => i.startMin + i.durationMin <= routine.dayEnd)).toBe(true)
  })

  it('is idempotent', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(22)
  })
})

describe('seedIfEmpty golden fixture', () => {
  it('places exactly 66 instances', async () => {
    await seedIfEmpty()
    expect(await db.instances.count()).toBe(66)
  })

  it('places the named one-offs on their exact days and times', async () => {
    await seedIfEmpty()
    const byName = new Map((await db.templates.toArray()).map((t) => [t.name, t.id]))
    const instances = await db.instances.toArray()
    const at = (name: string) =>
      instances
        .filter((i) => i.templateId === byName.get(name))
        .map((i) => [i.weekday, i.startMin, i.durationMin])
        .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)

    expect(at('Brusle')).toEqual([[6, 1080, 120]])
    expect(at('Movie')).toEqual([[4, 1260, 180]])
    expect(at('Serralves')).toEqual([[4, 960, 60]])
    expect(at('Beach')).toEqual([[1, 840, 120], [3, 840, 120]])
    expect(at('Workout')).toEqual([[0, 1110, 90], [4, 1110, 90]])
  })

  it('does not duplicate instances when re-run', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.instances.count()).toBe(66)
  })

  it('survives two concurrent callers', async () => {
    await Promise.all([seedIfEmpty(), seedIfEmpty()])
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(22)
    expect(await db.instances.count()).toBe(66)
  })
})
