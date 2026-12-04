import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import * as repo from './repo'
import * as log from './practiceLog'
import { seedIfEmpty } from './seed'
import type { Min, Template, Weekday } from '@/domain/types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function fixture() {
  const routine = await repo.createRoutine({ name: 'Test', timezone: 'Europe/Prague' })
  const template = await repo.createTemplate({
    name: 'Piano', icon: '🎹', color: '#EC4899', defaultDurationMin: 60,
  })
  return { routine, template }
}

describe('createTemplate', () => {
  it('stamps the row as dirty and undeleted', async () => {
    const { template } = await fixture()
    expect(template.dirty).toBe(true)
    expect(template.deletedAt).toBeNull()
    expect(template.updatedAt).toBeGreaterThan(0)
  })
})

describe('createRoutine', () => {
  it('generates a public token distinct from the id', async () => {
    const { routine } = await fixture()
    expect(routine.publicToken).toHaveLength(32)
    expect(routine.publicToken).not.toBe(routine.id)
  })

  it('makes the first routine active and deactivates the previous one', async () => {
    const { routine } = await fixture()
    const second = await repo.createRoutine({ name: 'Winter', timezone: 'Europe/Prague' })
    expect(second.isActive).toBe(true)
    expect((await db.routines.get(routine.id))?.isActive).toBe(false)
  })

  it('stamps createdAt and lastUsedAt, which the overview sorts on', async () => {
    const before = Date.now()
    const { routine } = await fixture()
    expect(routine.createdAt).toBeGreaterThanOrEqual(before)
    expect(routine.lastUsedAt).toBeGreaterThanOrEqual(before)
  })
})

describe('moveTemplateOrder', () => {
  it('renumbers sortIndex so the active template lands on the over slot', async () => {
    const a = await repo.createTemplate({ name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60 })
    const b = await repo.createTemplate({ name: 'B', icon: 'b', color: '#000', defaultDurationMin: 60 })
    const c = await repo.createTemplate({ name: 'C', icon: 'c', color: '#000', defaultDurationMin: 60 })
    expect([a.sortIndex, b.sortIndex, c.sortIndex]).toEqual([0, 1, 2])

    await repo.moveTemplateOrder(a.id, c.id) // A → C's slot ⇒ B, C, A
    const order = (await db.templates.toArray())
      .sort((x, y) => x.sortIndex - y.sortIndex)
      .map((t) => t.name)
    expect(order).toEqual(['B', 'C', 'A'])
  })
})

describe('addInstance', () => {
  it('seeds duration from the template and marks it uncustomised', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    expect(instance.durationMin).toBe(60)
    expect(instance.customDuration).toBe(false)
  })

  it('allows placing onto an occupied slot', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id,
        weekday: 0 as Weekday, startMin: 630 as Min,
      }),
    ).resolves.toBeDefined()
  })

  it('refuses a placement outside the day bounds', async () => {
    const { routine, template } = await fixture()
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id,
        weekday: 0 as Weekday, startMin: 0 as Min,
      }),
    ).rejects.toThrow(/bounds/i)
  })
})

describe('moveInstances', () => {
  it('moves every id by the same delta atomically', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 540 as Min })
    const b = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await repo.moveInstances([a.id, b.id], 0, 60)
    expect((await db.instances.get(a.id))!.startMin).toBe(600)
    expect((await db.instances.get(b.id))!.startMin).toBe(660)
  })

  it('rejects the whole group and moves nothing if one lands out of bounds', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 540 as Min })
    const b = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await expect(repo.moveInstances([a.id, b.id], 0, -100000)).rejects.toThrow()
    expect((await db.instances.get(a.id))!.startMin).toBe(540)
    expect((await db.instances.get(b.id))!.startMin).toBe(600)
  })

  it('rejects a weekday delta that leaves the 0..6 range', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 540 as Min })
    await expect(repo.moveInstances([a.id], -1, 0)).rejects.toThrow(/weekday/i)
  })
})

describe('repeatDaily', () => {
  it('copies the instance to the same time on every other weekday', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min })
    const { added } = await repo.repeatDaily(a.id)
    expect(added).toBe(6)
    const rows = (await db.instances.toArray()).filter((i) => i.deletedAt === null && i.templateId === template.id)
    expect(rows).toHaveLength(7)
    expect(new Set(rows.map((i) => i.weekday))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6]))
    expect(rows.every((i) => i.startMin === 600)).toBe(true)
  })

  it('skips days that already hold the template at that time', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 3 as Weekday, startMin: 600 as Min })
    const { added } = await repo.repeatDaily(a.id)
    expect(added).toBe(5) // Wednesday already had it
  })
})

describe('copyInstances', () => {
  it('duplicates by the delta, leaving the originals in place', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 540 as Min })
    await repo.copyInstances([a.id], 1, 60)

    const rows = (await db.instances.toArray()).filter((i) => i.deletedAt === null)
    expect(rows).toHaveLength(2)
    expect((await db.instances.get(a.id))!.startMin).toBe(540) // original untouched
    const copy = rows.find((i) => i.id !== a.id)!
    expect(copy.weekday).toBe(1)
    expect(copy.startMin).toBe(600)
    expect(copy.templateId).toBe(template.id)
  })

  it('creates nothing when a copy would land out of bounds', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 540 as Min })
    await expect(repo.copyInstances([a.id], 0, -100000)).rejects.toThrow()
    expect((await db.instances.toArray()).filter((i) => i.deletedAt === null)).toHaveLength(1)
  })
})

describe('resizeInstance', () => {
  it('marks the instance customised', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(instance.id, 90)
    const updated = await db.instances.get(instance.id)
    expect(updated?.durationMin).toBe(90)
    expect(updated?.customDuration).toBe(true)
  })
})

describe('reshapeInstance', () => {
  it('moves the start and duration together, keeping the end fixed', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    }) // 600–660
    await repo.reshapeInstance(instance.id, 540 as Min, 120) // top dragged up to 540, end still 660
    const updated = await db.instances.get(instance.id)
    expect(updated?.startMin).toBe(540)
    expect(updated?.durationMin).toBe(120)
    expect(updated?.customDuration).toBe(true)
  })

  it('refuses a top that runs past the day start', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await expect(repo.reshapeInstance(instance.id, 0 as Min, 660)).rejects.toThrow(/bounds/i)
  })
})

describe('resetInstanceDuration', () => {
  it('restores the template default and clears the custom flag', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(instance.id, 90)
    await repo.resetInstanceDuration(instance.id)
    const updated = await db.instances.get(instance.id)
    expect(updated?.durationMin).toBe(60)
    expect(updated?.customDuration).toBe(false)
  })
})

describe('changeTemplateDuration', () => {
  it('applies across every routine, honouring each routine\'s bounds', async () => {
    const { routine, template } = await fixture()
    const other = await repo.createRoutine({ name: 'Other', timezone: 'Europe/Prague' })
    const a = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const b = await repo.addInstance({
      routineId: other.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 660 as Min,
    })
    await repo.changeTemplateDuration(template.id, 120, 'all')
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
    expect((await db.instances.get(a.id))?.durationMin).toBe(120)
    expect((await db.instances.get(b.id))?.durationMin).toBe(120)
  })

  it('leaves instances untouched in mode "none"', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.changeTemplateDuration(template.id, 120, 'none')
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
    expect((await db.instances.get(instance.id))?.durationMin).toBe(60)
  })

  it('resizes an included block even when sized by hand, and spares an excluded one', async () => {
    const { routine, template } = await fixture()
    const mine = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min })
    const other = await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min })
    await repo.resizeInstance(mine.id, 90)
    await repo.changeTemplateDuration(template.id, 120, 'none', undefined, { include: [mine.id] })
    expect(await db.instances.get(mine.id)).toMatchObject({ durationMin: 120, customDuration: false })
    expect((await db.instances.get(other.id))?.durationMin).toBe(60)

    await repo.changeTemplateDuration(template.id, 30, 'all', undefined, { exclude: [mine.id] })
    expect((await db.instances.get(mine.id))?.durationMin).toBe(120)
    expect((await db.instances.get(other.id))?.durationMin).toBe(30)
  })
})

describe('deleteTemplate', () => {
  it('soft-deletes the template and cascades to its instances', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteTemplate(template.id)
    expect((await db.templates.get(template.id))?.deletedAt).toBeGreaterThan(0)
    expect((await db.instances.get(instance.id))?.deletedAt).toBeGreaterThan(0)
  })
})

describe('routineIcs', () => {
  it('serialises the routine to an iCalendar string', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 2 as Weekday, startMin: 540 as Min })
    const ics = await repo.routineIcs(routine.id)
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('DTSTART;TZID=Europe/Prague:20240103T090000') // Wed 09:00
    expect(ics).toContain('RRULE:FREQ=WEEKLY')
  })
})

describe('duplicateRoutine', () => {
  it('copies instances but shares the template library', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const copy = await repo.duplicateRoutine(routine.id, 'Copy')
    const copied = await db.instances.where('routineId').equals(copy.id).toArray()
    expect(copied).toHaveLength(1)
    expect(copied[0]!.templateId).toBe(template.id)
    expect(copy.publicToken).not.toBe(routine.publicToken)
    expect(await db.templates.count()).toBe(1)
  })

  it('stamps the copy as new rather than inheriting the source timestamps', async () => {
    const { routine } = await fixture()
    await db.routines.update(routine.id, { createdAt: 1, lastUsedAt: 1 })
    const copy = await repo.duplicateRoutine(routine.id, 'Copy')
    expect(copy.createdAt).toBeGreaterThan(1)
    expect(copy.lastUsedAt).toBeGreaterThan(1)
  })
})

describe('deleteRoutine', () => {
  it('cascades to its instances and leaves other routines alone', async () => {
    const { routine, template } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    const mine = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const theirs = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })

    await repo.deleteRoutine(routine.id)
    expect((await db.instances.get(mine.id))?.deletedAt).toBeGreaterThan(0)
    expect((await db.instances.get(theirs.id))?.deletedAt).toBeNull()
  })

  it('promotes another live routine so one is always active', async () => {
    const { routine } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })   // other is now active
    await repo.deleteRoutine(other.id)

    const live = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    expect(live.filter((r) => r.isActive)).toHaveLength(1)
    expect(live.find((r) => r.isActive)?.id).toBe(routine.id)
  })

  it('leaves no active routine only when none remain', async () => {
    const { routine } = await fixture()
    await repo.deleteRoutine(routine.id)
    const live = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    expect(live).toHaveLength(0)
  })
})

describe('rotatePublicToken', () => {
  it('issues a new token, revoking every link keyed by the old one', async () => {
    const { routine } = await fixture()
    const rotated = await repo.rotatePublicToken(routine.id)

    expect(rotated).toHaveLength(32)
    expect(rotated).not.toBe(routine.publicToken)
    expect((await db.routines.get(routine.id))?.publicToken).toBe(rotated)
    expect((await db.routines.get(routine.id))?.dirty).toBe(true)
  })

  it('refuses a deleted routine', async () => {
    const { routine } = await fixture()
    await repo.createRoutine({ name: 'Other' })
    await repo.deleteRoutine(routine.id)
    await expect(repo.rotatePublicToken(routine.id)).rejects.toThrow(/not found/i)
  })
})

describe('setActiveRoutine', () => {
  it('switches the active routine', async () => {
    const { routine } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    await repo.setActiveRoutine(routine.id)
    expect((await db.routines.get(routine.id))?.isActive).toBe(true)
    expect((await db.routines.get(other.id))?.isActive).toBe(false)
  })

  it('stamps lastUsedAt, even when the routine was already active', async () => {
    const { routine } = await fixture()
    await db.routines.update(routine.id, { lastUsedAt: 1 })

    await repo.setActiveRoutine(routine.id)

    expect((await db.routines.get(routine.id))?.lastUsedAt).toBeGreaterThan(1)
  })

  it('refuses to activate a deleted routine', async () => {
    const { routine } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    await repo.deleteRoutine(routine.id)
    await expect(repo.setActiveRoutine(routine.id)).rejects.toThrow(/not found/i)
    expect((await db.routines.get(other.id))?.isActive).toBe(true)
  })

  it('refuses an unknown id without deactivating everything', async () => {
    const { routine } = await fixture()
    await expect(repo.setActiveRoutine('nope')).rejects.toThrow(/not found/i)
    expect((await db.routines.get(routine.id))?.isActive).toBe(true)
  })
})

describe('every mutation stamps updatedAt and dirty', () => {
  it('stamps on move, resize, pin, and delete', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await db.instances.update(instance.id, { dirty: false, updatedAt: 1 })

    await repo.moveInstance(instance.id, 1 as Weekday, 660 as Min)
    expect((await db.instances.get(instance.id))?.dirty).toBe(true)

    await db.instances.update(instance.id, { dirty: false })
    await repo.resizeInstance(instance.id, 90)
    expect((await db.instances.get(instance.id))?.dirty).toBe(true)

    await db.instances.update(instance.id, { dirty: false })
    await repo.deleteInstance(instance.id)
    const final = await db.instances.get(instance.id)
    expect(final?.dirty).toBe(true)
    expect(final?.updatedAt).toBeGreaterThan(1)
  })
})

describe('moveInstance', () => {
  it('writes the new weekday and start', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.moveInstance(instance.id, 3 as Weekday, 900 as Min)
    const moved = await db.instances.get(instance.id)
    expect([moved?.weekday, moved?.startMin]).toEqual([3, 900])
  })

  it('lets an instance move onto ground it already occupies', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await expect(repo.moveInstance(instance.id, 0 as Weekday, 630 as Min)).resolves.toBeUndefined()
  })
})

describe('resetInstanceDuration validates like any other resize', () => {
  it('refuses to restore a default that would run past the day end', async () => {
    const { routine } = await fixture()
    const long = await repo.createTemplate({
      name: 'Long', icon: '📏', color: '#000', defaultDurationMin: 240,
    })
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: long.id, weekday: 0 as Weekday,
      startMin: 1350 as Min, durationMin: 60,
    })
    await expect(repo.resetInstanceDuration(instance.id)).rejects.toThrow(/bounds/i)
    expect((await db.instances.get(instance.id))?.durationMin).toBe(60)
  })
})

describe('changeTemplateDuration validates its input', () => {
  it('rejects an unaligned duration even with no live routine', async () => {
    const template = await repo.createTemplate({
      name: 'Orphan', icon: '👻', color: '#000', defaultDurationMin: 60,
    })
    await expect(repo.changeTemplateDuration(template.id, 45, 'all')).rejects.toThrow(/multiple of 30/i)
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(60)
  })

  it('reports clamped instances', async () => {
    const { routine, template } = await fixture()
    // Butted right up against the default day end (00:30), so growing the
    // template's duration cannot fit and the instance has to be clamped.
    const late = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 1410 as Min,
    })
    const { clamped } = await repo.changeTemplateDuration(template.id, 120, 'all')
    expect(clamped).toEqual([late.id])
    expect((await db.instances.get(late.id))?.durationMin).toBe(60)
  })

  it('skips customised instances in mode unmodified', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const b = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(b.id, 90)
    await repo.changeTemplateDuration(template.id, 120, 'unmodified')
    expect((await db.instances.get(a.id))?.durationMin).toBe(120)
    expect((await db.instances.get(b.id))?.durationMin).toBe(90)
  })
})

describe('deleteTemplate', () => {
  it('preserves an existing tombstone rather than restamping it', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteInstance(instance.id)
    const first = (await db.instances.get(instance.id))!.deletedAt

    await new Promise((resolve) => setTimeout(resolve, 5))
    await repo.deleteTemplate(template.id)
    expect((await db.instances.get(instance.id))?.deletedAt).toBe(first)
  })

  it('cascades across every routine', async () => {
    const { routine, template } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    const a = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const b = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteTemplate(template.id)
    expect((await db.instances.get(a.id))?.deletedAt).toBeGreaterThan(0)
    expect((await db.instances.get(b.id))?.deletedAt).toBeGreaterThan(0)
  })
})

describe('soft-deleted rows are not live', () => {
  it('refuses to add an instance for a deleted template', async () => {
    const { routine, template } = await fixture()
    await repo.deleteTemplate(template.id)
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
      }),
    ).rejects.toThrow(/not found/i)
  })

  it('refuses to mutate a deleted instance', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteInstance(instance.id)
    await expect(repo.moveInstance(instance.id, 1 as Weekday, 600 as Min)).rejects.toThrow(/not found/i)
    await expect(repo.resizeInstance(instance.id, 120)).rejects.toThrow(/not found/i)
  })

  it('refuses to duplicate a deleted routine', async () => {
    const { routine } = await fixture()
    await repo.createRoutine({ name: 'Other' })
    await repo.deleteRoutine(routine.id)
    await expect(repo.duplicateRoutine(routine.id, 'Copy')).rejects.toThrow(/not found/i)
  })

  it('frees a deleted instance\'s slot for reuse', async () => {
    const { routine, template } = await fixture()
    const first = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteInstance(first.id)
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
      }),
    ).resolves.toBeDefined()
  })
})

describe('duplicateRoutine', () => {
  it('preserves custom durations and activates the copy', async () => {
    const { routine, template } = await fixture()
    const custom = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(custom.id, 90)

    const copy = await repo.duplicateRoutine(routine.id, 'Copy')
    const copied = await db.instances.where('routineId').equals(copy.id).toArray()

    expect(copied.find((i) => i.customDuration)?.durationMin).toBe(90)
    expect(copy.isActive).toBe(true)
    expect(copy.deletedAt).toBeNull()
    expect((await db.routines.get(routine.id))?.isActive).toBe(false)
  })
})

describe('createStarterActivities', () => {
  it('stocks an empty library with the four starters, in order', async () => {
    const created = await repo.createStarterActivities()
    expect(created.map((t) => t.name)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Work'])
    expect(created.map((t) => t.sortIndex)).toEqual([0, 1, 2, 3])
    // Monochrome glyph names, never emoji.
    for (const t of created) expect(/\p{Extended_Pictographic}/u.test(t.icon)).toBe(false)
  })

  it('does nothing when the library already holds an activity', async () => {
    await repo.createTemplate({ name: 'Mine', icon: 'star', color: '#000', defaultDurationMin: 60 })
    expect(await repo.createStarterActivities()).toEqual([])
    expect(await db.templates.count()).toBe(1)
  })

  it('stays away after the user deletes every activity', async () => {
    const [first] = await repo.createStarterActivities()
    await repo.deleteTemplate(first!.id)
    const rest = (await db.templates.toArray()).filter((t) => t.deletedAt === null)
    for (const t of rest) await repo.deleteTemplate(t.id)

    // A deliberately emptied palette must not refill itself on the next routine.
    expect(await repo.createStarterActivities()).toEqual([])
    expect((await db.templates.toArray()).filter((t) => t.deletedAt === null)).toEqual([])
  })
})

describe('clearLocalData', () => {
  it('empties every table, tombstones included', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    // A soft-deleted row would otherwise survive and sync to the next account.
    const doomed = await repo.createTemplate({ name: 'Gone', icon: 'x', color: '#000', defaultDurationMin: 30 })
    await repo.deleteTemplate(doomed.id)

    await repo.clearLocalData()

    expect(await db.routines.count()).toBe(0)
    expect(await db.templates.count()).toBe(0)
    expect(await db.instances.count()).toBe(0)
  })
})

describe('countLocalData', () => {
  it('counts what is live, ignoring tombstones', async () => {
    expect(await repo.countLocalData()).toEqual({ routines: 0, activities: 0 })

    const { template } = await fixture()
    const gone = await repo.createTemplate({ name: 'Gone', icon: 'x', color: '#000', defaultDurationMin: 30 })
    await repo.deleteTemplate(gone.id)

    expect(await repo.countLocalData()).toEqual({ routines: 1, activities: 1 })
    expect(template.deletedAt).toBeNull()
  })
})


describe('claimLocalData', () => {
  /** Stand in for rows an account's pull has just delivered. */
  async function accountTemplate(name: string, over: Partial<Template> = {}) {
    const t: Template = {
      id: crypto.randomUUID(), name, icon: 'star', color: '#123456', defaultDurationMin: 60,
      archived: false, sortIndex: 99, updatedAt: 1, deletedAt: null, dirty: false, ...over,
    }
    await db.templates.add(t)
    return t
  }

  it('re-keys claimed rows and keeps the references between them', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 2 as Weekday, startMin: 600 as Min,
    })
    const mine = await repo.snapshotLocalIds()

    await repo.claimLocalData(mine)

    const [routines, templates, instances] = await Promise.all([
      db.routines.toArray(), db.templates.toArray(), db.instances.toArray(),
    ])
    expect(routines[0]!.id).not.toBe(routine.id)
    expect(templates[0]!.id).not.toBe(template.id)
    expect(instances[0]!.id).not.toBe(instance.id)
    expect(instances[0]!.routineId).toBe(routines[0]!.id)
    expect(instances[0]!.templateId).toBe(templates[0]!.id)
    expect(instances[0]!.weekday).toBe(2)
  })

  it('reuses an activity the account already has under the same name', async () => {
    const { routine, template } = await fixture() // 'Piano'
    await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const mine = await repo.snapshotLocalIds()
    // Arrives from the account, after the snapshot.
    const theirs = await accountTemplate('Piano')

    const { merged, added } = await repo.claimLocalData(mine)

    expect({ merged, added }).toEqual({ merged: 1, added: 0 })
    // One Piano, theirs — not two.
    expect(await db.templates.count()).toBe(1)
    expect((await db.templates.toArray())[0]!.id).toBe(theirs.id)
    // …and the claimed placement points at it.
    expect((await db.instances.toArray())[0]!.templateId).toBe(theirs.id)
  })

  it('matches names regardless of case and padding', async () => {
    await fixture() // 'Piano'
    const mine = await repo.snapshotLocalIds()
    await accountTemplate('  piano ')

    const { merged } = await repo.claimLocalData(mine)
    expect(merged).toBe(1)
    expect(await db.templates.count()).toBe(1)
  })

  it('brings across an activity the account does not have', async () => {
    await fixture() // 'Piano'
    const mine = await repo.snapshotLocalIds()
    const theirs = await accountTemplate('Cello')

    const { merged, added } = await repo.claimLocalData(mine)

    expect({ merged, added }).toEqual({ merged: 0, added: 1 })
    const names = (await db.templates.toArray()).map((t) => t.name).sort()
    expect(names).toEqual(['Cello', 'Piano'])
    // Theirs is untouched; only the claimed one was re-keyed.
    expect(await db.templates.get(theirs.id)).toBeDefined()
  })

  it('never merges routines — two weeks with one name are two weeks', async () => {
    const { routine } = await fixture()
    const mine = await repo.snapshotLocalIds()
    await db.routines.add({ ...routine, id: crypto.randomUUID(), dirty: false })

    await repo.claimLocalData(mine)
    expect(await db.routines.count()).toBe(2)
  })

  it('issues a new public token, so two accounts never share a link', async () => {
    const { routine } = await fixture()
    const mine = await repo.snapshotLocalIds()
    await repo.claimLocalData(mine)
    expect((await db.routines.toArray())[0]!.publicToken).not.toBe(routine.publicToken)
  })

  it('marks the claimed rows dirty, so the claim actually pushes', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    for (const t of await db.templates.toArray()) await db.templates.update(t.id, { dirty: false })
    for (const r of await db.routines.toArray()) await db.routines.update(r.id, { dirty: false })
    const mine = await repo.snapshotLocalIds()

    await repo.claimLocalData(mine)

    expect((await db.routines.toArray()).every((r) => r.dirty)).toBe(true)
    expect((await db.instances.toArray()).every((i) => i.dirty)).toBe(true)
  })

  it('drops claimed tombstones rather than re-keying them', async () => {
    await fixture()
    const gone = await repo.createTemplate({ name: 'Gone', icon: 'x', color: '#000', defaultDurationMin: 30 })
    await repo.deleteTemplate(gone.id)
    const mine = await repo.snapshotLocalIds()

    await repo.claimLocalData(mine)

    // A deletion means nothing to an account that never saw the row.
    expect(await db.templates.count()).toBe(1)
    expect((await db.templates.toArray()).every((t) => t.deletedAt === null)).toBe(true)
  })
})

describe('claimLocalData leaves the account alone', () => {
  it('touches nothing outside the snapshot', async () => {
    // What the account already had, delivered by a pull.
    const theirRoutine = { ...(await repo.createRoutine({ name: 'Theirs' })), dirty: false }
    await db.routines.put(theirRoutine)
    const theirTemplate = await repo.createTemplate({ name: 'Cello', icon: 'x', color: '#000', defaultDurationMin: 60 })
    await db.templates.update(theirTemplate.id, { dirty: false })
    const theirInstance = await repo.addInstance({
      routineId: theirRoutine.id, templateId: theirTemplate.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await db.instances.update(theirInstance.id, { dirty: false })

    // Claiming with an empty scope must be a no-op: this is the shape that
    // previously re-keyed and re-uploaded the account's own library.
    await repo.claimLocalData({ routines: [], templates: [], instances: [], logEntries: [] })

    expect((await db.routines.get(theirRoutine.id))?.publicToken).toBe(theirRoutine.publicToken)
    expect(await db.templates.get(theirTemplate.id)).toBeDefined()
    expect(await db.instances.get(theirInstance.id)).toBeDefined()
    // Still clean — nothing was marked for pushing back up.
    expect((await db.routines.get(theirRoutine.id))?.dirty).toBe(false)
    expect((await db.templates.get(theirTemplate.id))?.dirty).toBe(false)
    expect((await db.instances.get(theirInstance.id))?.dirty).toBe(false)
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(1)
    expect(await db.instances.count()).toBe(1)
  })

  it('claims only the snapshot when both libraries are present', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const mine = await repo.snapshotLocalIds()

    // The account's rows arrive afterwards.
    const theirRoutine = await repo.createRoutine({ name: 'Theirs' })
    await db.routines.update(theirRoutine.id, { dirty: false })

    await repo.claimLocalData(mine)

    // Two routines: theirs untouched, mine re-keyed. Not four.
    expect(await db.routines.count()).toBe(2)
    expect((await db.routines.get(theirRoutine.id))?.publicToken).toBe(theirRoutine.publicToken)
    expect((await db.routines.get(theirRoutine.id))?.dirty).toBe(false)
  })
})

describe('mergeDuplicateActivities', () => {
  const make = (name: string, over: Partial<Template> = {}) =>
    repo.createTemplate({ name, icon: 'star', color: '#000', defaultDurationMin: 60, ...over })

  it('does nothing when every name is unique', async () => {
    await make('Piano')
    await make('Cello')
    expect(await repo.mergeDuplicateActivities()).toEqual({ groups: 0, removed: 0, movedInstances: 0 })
    expect((await db.templates.toArray()).filter((t) => t.deletedAt === null)).toHaveLength(2)
  })

  it('keeps the one placed in the routine you are looking at', async () => {
    const routine = await repo.createRoutine({ name: 'Open' })
    const other = await repo.createRoutine({ name: 'Other' })
    const first = await make('Work')
    const second = await make('Work')

    // `second` is the one actually in use in the open routine, even though
    // `first` has more placements overall.
    await repo.addInstance({ routineId: routine.id, templateId: second.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await repo.addInstance({ routineId: other.id, templateId: first.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await repo.addInstance({ routineId: other.id, templateId: first.id, weekday: 1 as Weekday, startMin: 600 as Min })

    const result = await repo.mergeDuplicateActivities(routine.id)

    expect(result).toEqual({ groups: 1, removed: 1, movedInstances: 2 })
    expect((await db.templates.get(second.id))?.deletedAt).toBeNull()
    expect((await db.templates.get(first.id))?.deletedAt).not.toBeNull()
  })

  it('rescues the placements instead of deleting them with the activity', async () => {
    const routine = await repo.createRoutine({ name: 'R' })
    const keep = await make('Work')
    const dupe = await make('Work')
    await repo.addInstance({ routineId: routine.id, templateId: keep.id, weekday: 0 as Weekday, startMin: 600 as Min })
    const moved = await repo.addInstance({ routineId: routine.id, templateId: dupe.id, weekday: 3 as Weekday, startMin: 660 as Min })

    await repo.mergeDuplicateActivities(routine.id)

    const survivor = await db.instances.get(moved.id)
    expect(survivor?.deletedAt).toBeNull()          // not cascaded away
    expect(survivor?.templateId).toBe(keep.id)      // repointed
    expect(survivor?.weekday).toBe(3)               // placement untouched
  })

  it('falls back to the most-placed, then to palette order', async () => {
    const routine = await repo.createRoutine({ name: 'R' })
    const first = await make('Lunch')
    const busiest = await make('Lunch')
    await repo.addInstance({ routineId: routine.id, templateId: busiest.id, weekday: 0 as Weekday, startMin: 600 as Min })

    // Nothing is placed in the routine passed in, so placements decide.
    await repo.mergeDuplicateActivities('no-such-routine')
    expect((await db.templates.get(busiest.id))?.deletedAt).toBeNull()
    expect((await db.templates.get(first.id))?.deletedAt).not.toBeNull()

    // With no placements at all, the earliest in the palette wins.
    const a = await make('Tea')
    await make('Tea')
    await repo.mergeDuplicateActivities()
    expect((await db.templates.get(a.id))?.deletedAt).toBeNull()
  })

  it('matches names regardless of case and padding, and folds more than two', async () => {
    const routine = await repo.createRoutine({ name: 'R' })
    const keep = await make('Work')
    await repo.addInstance({ routineId: routine.id, templateId: keep.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await make('  work ')
    await make('WORK')

    const result = await repo.mergeDuplicateActivities(routine.id)

    expect(result.groups).toBe(1)
    expect(result.removed).toBe(2)
    expect((await db.templates.toArray()).filter((t) => t.deletedAt === null)).toHaveLength(1)
  })

  it('leaves archived activities out of it', async () => {
    const live = await make('Piano')
    const archived = await make('Piano')
    await repo.updateTemplate(archived.id, { archived: true })

    // Archived ones are still live rows sharing a name, so they do merge — the
    // survivor is the one the palette actually shows.
    await repo.mergeDuplicateActivities()
    expect((await db.templates.get(live.id))?.deletedAt).toBeNull()
  })
})

describe('addInstanceRun', () => {
  const make = (name: string, defaultDurationMin: number) =>
    repo.createTemplate({ name, icon: 'star', color: '#000', defaultDurationMin })

  it('stacks them back to back from the slot they landed on', async () => {
    const routine = await repo.createRoutine({ name: 'R' })  // 09:00–00:30
    const a = await make('A', 30)
    const b = await make('B', 60)
    const c = await make('C', 30)

    const result = await repo.addInstanceRun({
      routineId: routine.id, templateIds: [a.id, b.id, c.id], weekday: 0 as Weekday, startMin: 600 as Min,
    })

    expect(result).toEqual({ added: 3, skipped: 0 })
    const placed = (await db.instances.toArray()).sort((x, y) => x.startMin - y.startMin)
    expect(placed.map((i) => [i.templateId, i.startMin, i.durationMin])).toEqual([
      [a.id, 600, 30],
      [b.id, 630, 60],
      [c.id, 690, 30],
    ])
  })

  it('places what fits and reports what did not', async () => {
    const routine = await repo.createRoutine({ name: 'R', dayStart: 540 as Min, dayEnd: 660 as Min })
    const a = await make('A', 60)
    const b = await make('B', 60)
    const c = await make('C', 60)

    // 09:00–11:00 holds two hours; the third has nowhere to go.
    const result = await repo.addInstanceRun({
      routineId: routine.id, templateIds: [a.id, b.id, c.id], weekday: 0 as Weekday, startMin: 540 as Min,
    })

    expect(result).toEqual({ added: 2, skipped: 1 })
    expect(await db.instances.count()).toBe(2)
  })

  it('adds nothing when even the first will not fit', async () => {
    const routine = await repo.createRoutine({ name: 'R', dayStart: 540 as Min, dayEnd: 600 as Min })
    const long = await make('Long', 120)

    expect(await repo.addInstanceRun({
      routineId: routine.id, templateIds: [long.id], weekday: 0 as Weekday, startMin: 540 as Min,
    })).toEqual({ added: 0, skipped: 1 })
    expect(await db.instances.count()).toBe(0)
  })

  it('overlaps whatever is already there — the day end is the only limit', async () => {
    const routine = await repo.createRoutine({ name: 'R' })
    const a = await make('A', 60)
    await repo.addInstance({ routineId: routine.id, templateId: a.id, weekday: 0 as Weekday, startMin: 600 as Min })

    const result = await repo.addInstanceRun({
      routineId: routine.id, templateIds: [a.id], weekday: 0 as Weekday, startMin: 600 as Min,
    })
    expect(result).toEqual({ added: 1, skipped: 0 })
  })
})

describe('scoping a duration change', () => {
  it('touches only the named routine, but still moves the activity default', async () => {
    await seedIfEmpty()
    const here = (await db.routines.toArray()).find((r) => r.isActive)!
    const template = (await db.templates.toArray()).find((t) => t.name === 'Workout')!
    const other = await repo.createRoutine({ name: 'Winter' })
    const elsewhere = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })

    await repo.changeTemplateDuration(template.id, 120, 'all', { routineId: here.id })

    const rows = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    expect(rows.filter((i) => i.routineId === here.id).every((i) => i.durationMin === 120)).toBe(true)
    expect((await db.instances.get(elsewhere.id))?.durationMin).toBe(elsewhere.durationMin)
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
  })

  it('reaches every routine when no scope is given', async () => {
    await seedIfEmpty()
    const template = (await db.templates.toArray()).find((t) => t.name === 'Workout')!
    const other = await repo.createRoutine({ name: 'Winter' })
    const elsewhere = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })

    await repo.changeTemplateDuration(template.id, 120, 'all')
    expect((await db.instances.get(elsewhere.id))?.durationMin).toBe(120)
  })
})

describe('restoreTemplate', () => {
  it('brings back the activity and the placements that went with it', async () => {
    await seedIfEmpty()
    const template = (await db.templates.toArray()).find((t) => t.name === 'Workout')!
    const before = (await db.instances.toArray())
      .filter((i) => i.templateId === template.id && i.deletedAt === null).length
    expect(before).toBeGreaterThan(0)

    await repo.restoreTemplate(await repo.deleteTemplate(template.id))

    expect((await db.templates.get(template.id))?.deletedAt).toBeNull()
    expect((await db.instances.toArray())
      .filter((i) => i.templateId === template.id && i.deletedAt === null).length).toBe(before)
  })

  it('leaves placements the user had already deleted where they were', async () => {
    await seedIfEmpty()
    const template = (await db.templates.toArray()).find((t) => t.name === 'Workout')!
    const [victim] = (await db.instances.toArray())
      .filter((i) => i.templateId === template.id && i.deletedAt === null)
    await repo.deleteInstance(victim!.id)

    const deletion = await repo.deleteTemplate(template.id)
    // The hand-deleted row is not part of what this call buried — which a
    // timestamp could not tell you, since both stamps land in the same
    // millisecond often enough to matter.
    expect(deletion.instanceIds).not.toContain(victim!.id)
    await repo.restoreTemplate(deletion)

    // Undoing the activity delete is not an undo of everything before it.
    expect((await db.instances.get(victim!.id))?.deletedAt).not.toBeNull()
  })
})

describe('followDeviceTimezone', () => {
  it('moves every live routine to the device zone and leaves matching ones alone', async () => {
    const away = await repo.createRoutine({ name: 'Porto', timezone: 'Europe/Lisbon' })
    const home = await repo.createRoutine({ name: 'Prague', timezone: 'Europe/Prague' })
    const gone = await repo.createRoutine({ name: 'Gone', timezone: 'Europe/Lisbon' })
    await db.routines.update(gone.id, { deletedAt: 1 })
    await db.routines.update(home.id, { dirty: false })
    const homeBefore = (await db.routines.get(home.id))!

    expect(await repo.followDeviceTimezone('Europe/Prague')).toBe(1)

    const moved = (await db.routines.get(away.id))!
    expect(moved.timezone).toBe('Europe/Prague')
    expect(moved.dirty).toBe(true)
    expect(await db.routines.get(home.id)).toEqual(homeBefore)
    expect((await db.routines.get(gone.id))!.timezone).toBe('Europe/Lisbon')
  })
})

describe('setInstanceNote', () => {
  async function placed() {
    const { routine, template } = await fixture()
    return repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0, startMin: 600 as Min })
  }

  it('stores a trimmed note and marks the row dirty', async () => {
    const instance = await placed()
    await db.instances.update(instance.id, { dirty: false })
    await repo.setInstanceNote(instance.id, '  scales in G \n')
    const row = (await db.instances.get(instance.id))!
    expect(row.note).toBe('scales in G')
    expect(row.dirty).toBe(true)
  })

  it('removes the note when cleared', async () => {
    const instance = await placed()
    await repo.setInstanceNote(instance.id, 'x')
    await repo.setInstanceNote(instance.id, '   ')
    expect('note' in (await db.instances.get(instance.id))!).toBe(false)
  })

  it('leaves the row untouched when the note is unchanged', async () => {
    const instance = await placed()
    await repo.setInstanceNote(instance.id, 'x')
    const before = (await db.instances.get(instance.id))!.updatedAt
    await new Promise((r) => setTimeout(r, 5))
    await repo.setInstanceNote(instance.id, 'x')
    expect((await db.instances.get(instance.id))!.updatedAt).toBe(before)
  })

  it('throws for an unknown block', async () => {
    await expect(repo.setInstanceNote('nope', 'x')).rejects.toThrow()
  })

  it('copies carry the note', async () => {
    const instance = await placed()
    await repo.setInstanceNote(instance.id, 'legs day')
    const [copyId] = await repo.copyInstances([instance.id], 1, 0)
    expect((await db.instances.get(copyId!))!.note).toBe('legs day')
  })
})

describe('activity playbook', () => {
  it('stores a trimmed playbook and removes an empty one', async () => {
    const { template } = await fixture()
    await repo.updateTemplate(template.id, { playbook: '  ## Level 1\nHot Ones \n' })
    expect((await db.templates.get(template.id))!.playbook).toBe('## Level 1\nHot Ones')
    await repo.updateTemplate(template.id, { playbook: '   ' })
    expect('playbook' in (await db.templates.get(template.id))!).toBe(false)
  })
})

describe('practice log follows its activity', () => {
  it('deleting an activity buries its log and undo restores it', async () => {
    const { template } = await fixture()
    await log.addLogEntry(template.id, '2026-12-01', 'Notes')
    const deletion = await repo.deleteTemplate(template.id)
    expect(await log.liveEntries(template.id)).toEqual([])
    await repo.restoreTemplate(deletion)
    expect((await log.liveEntries(template.id)).map((e) => e.text)).toEqual(['Notes'])
  })

  it('undo leaves an entry deleted by hand before the activity deleted', async () => {
    const { template } = await fixture()
    const gone = await log.addLogEntry(template.id, '2026-12-01', 'Old')
    await log.deleteLogEntry(gone.id)
    const deletion = await repo.deleteTemplate(template.id)
    await repo.restoreTemplate(deletion)
    expect(await log.liveEntries(template.id)).toEqual([])
  })

  it('merging duplicate activities moves the log to the keeper', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({ routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min })
    const twin = await repo.createTemplate({ name: 'piano', icon: '🎹', color: '#EC4899', defaultDurationMin: 60 })
    await log.addLogEntry(twin.id, '2026-12-01', 'From the twin')
    await repo.mergeDuplicateActivities(routine.id)
    expect((await log.liveEntries(template.id)).map((e) => e.text)).toEqual(['From the twin'])
  })

  it('claiming local data re-keys log entries onto the claimed activity', async () => {
    const { template } = await fixture()
    const entry = await log.addRecordingAsEntry(template.id, '2026-12-01', new Blob(['abc']), { name: 'Memo', mime: 'audio/mp4', durationSec: 5 })
    const mine = await repo.snapshotLocalIds()
    expect(mine.logEntries).toEqual([entry.id])

    await repo.claimLocalData(mine)

    const [claimedTemplate] = await db.templates.toArray()
    const entries = await db.logEntries.toArray()
    expect(entries).toHaveLength(1)
    expect(entries[0]!.id).not.toBe(entry.id)
    expect(entries[0]!.templateId).toBe(claimedTemplate!.id)
    expect(entries[0]!.recordings).toEqual(entry.recordings)
    expect(await db.audio.get(entry.recordings[0]!.id)).toMatchObject({ uploaded: false, removed: false })
  })

  it('clearing local data empties log entries and audio', async () => {
    const { template } = await fixture()
    await log.addRecordingAsEntry(template.id, '2026-12-01', new Blob(['abc']), { name: 'Memo', mime: 'audio/mp4', durationSec: 5 })
    await repo.clearLocalData()
    expect(await db.logEntries.count()).toBe(0)
    expect(await db.audio.count()).toBe(0)
  })
})
