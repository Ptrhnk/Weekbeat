import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import { performDrop } from './useDropAction'

// No `repo` or `Min`/`Weekday` imports: this suite drives `performDrop` through
// the same encoded id strings dnd-kit produces, and reads results back off `db`.

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

async function routineId() {
  return (await db.routines.toArray())[0]!.id
}

describe('performDrop', () => {
  it('adds an instance when a template is dropped on a free slot', async () => {
    const piano = (await db.templates.toArray()).find((t) => t.name === 'Piano')!
    const before = await db.instances.count()
    const result = await performDrop(await routineId(), `template:${piano.id}`, `slot:1:660`)
    expect(result).toEqual({ ok: true })
    expect(await db.instances.count()).toBe(before + 1)
  })

  it('moves an existing instance', async () => {
    const brusle = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
    const instance = (await db.instances.toArray()).find((i) => i.templateId === brusle.id)!
    const result = await performDrop(await routineId(), `instance:${instance.id}`, `slot:2:660`)
    expect(result).toEqual({ ok: true })
    const moved = await db.instances.get(instance.id)
    expect(moved?.weekday).toBe(2)
    expect(moved?.startMin).toBe(660)
  })

  it('allows a drop onto an occupied slot', async () => {
    const piano = (await db.templates.toArray()).find((t) => t.name === 'Piano')!
    // 09:00 Monday already holds the wake-up block; overlapping it is legal.
    const result = await performDrop(await routineId(), `template:${piano.id}`, `slot:0:540`)
    expect(result).toEqual({ ok: true })
    const added = (await db.instances.toArray())
      .find((i) => i.templateId === piano.id && i.weekday === 0 && i.startMin === 540)
    expect(added).toBeDefined()
  })

  it('reports a readable error when the drop runs past the day end', async () => {
    const beach = (await db.templates.toArray()).find((t) => t.name === 'Beach')!
    const result = await performDrop(await routineId(), `template:${beach.id}`, `slot:5:1410`)
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.message).toMatch(/bounds/i)
  })

  it('ignores a drop with an unparseable source or target', async () => {
    expect(await performDrop(await routineId(), 'garbage', 'slot:0:600')).toEqual({ ok: true })
    const piano = (await db.templates.toArray()).find((t) => t.name === 'Piano')!
    expect(await performDrop(await routineId(), `template:${piano.id}`, 'garbage')).toEqual({ ok: true })
  })

  it('moves an instance out of the morning stack', async () => {
    const wakeTemplate = (await db.templates.toArray()).find((t) => t.name === 'Wake up / walk')!
    const wake = (await db.instances.toArray())
      .find((i) => i.templateId === wakeTemplate.id && i.weekday === 0)!
    const result = await performDrop(await routineId(), `instance:${wake.id}`, `slot:0:1080`)
    expect(result.ok).toBe(true)
    expect((await db.instances.get(wake.id))?.startMin).toBe(1080)
  })
})
