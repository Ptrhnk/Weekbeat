import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { seedIfEmpty } from './seed'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('seedIfEmpty', () => {
  it('creates the default routine and library', async () => {
    await seedIfEmpty()
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(16)
    const routine = (await db.routines.toArray())[0]!
    expect(routine.isActive).toBe(true)
    expect(routine.dayStart).toBe(480)
    expect(routine.dayEnd).toBe(1440)
  })

  it('pins the morning stack on all seven days', async () => {
    await seedIfEmpty()
    const wake = (await db.templates.toArray()).find((t) => t.name === 'Wake up / walk')!
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === wake.id)
    expect(placed).toHaveLength(7)
    expect(placed.every((i) => i.pinned)).toBe(true)
    expect(placed.every((i) => i.startMin === 510)).toBe(true)
  })

  it('places the evening work block flush against the day end', async () => {
    await seedIfEmpty()
    const work = (await db.templates.toArray()).find((t) => t.name === 'Work')!
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === work.id)
    expect(placed).toHaveLength(5) // Mon–Fri
    expect(placed.every((i) => i.startMin + i.durationMin === 1440)).toBe(true)
  })

  it('is idempotent', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(16)
  })
})

describe('seedIfEmpty golden fixture', () => {
  it('places exactly 31 instances', async () => {
    await seedIfEmpty()
    expect(await db.instances.count()).toBe(31)
  })

  it('places the named one-offs on their exact days and times', async () => {
    await seedIfEmpty()
    const byName = new Map((await db.templates.toArray()).map((t) => [t.name, t.id]))
    const instances = await db.instances.toArray()
    const at = (name: string) =>
      instances
        .filter((i) => i.templateId === byName.get(name))
        .map((i) => [i.weekday, i.startMin])
        .sort((a, b) => a[0]! - b[0]!)

    expect(at('Brusle')).toEqual([[0, 1020]])
    expect(at('Hrazda')).toEqual([[3, 900], [6, 1050]])
    expect(at('FUHA prod')).toEqual([[6, 660]])
    expect(at('PT lesson')).toEqual([[6, 930]])
  })

  it('does not duplicate instances when re-run', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.instances.count()).toBe(31)
  })

  it('survives two concurrent callers', async () => {
    await Promise.all([seedIfEmpty(), seedIfEmpty()])
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(16)
    expect(await db.instances.count()).toBe(31)
  })
})
