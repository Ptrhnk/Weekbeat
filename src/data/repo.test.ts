import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import * as repo from './repo'
import type { Min, Weekday } from '@/domain/types'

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
    expect(instance.pinned).toBe(false)
  })

  it('refuses to place onto a pinned instance', async () => {
    const { routine, template } = await fixture()
    const first = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(first.id, true)
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id,
        weekday: 0 as Weekday, startMin: 630 as Min,
      }),
    ).rejects.toThrow(/pinned/i)
  })

  it('allows an overlap with a free instance', async () => {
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

describe('moveInstance', () => {
  it('refuses to move a pinned instance', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(instance.id, true)
    await expect(repo.moveInstance(instance.id, 1 as Weekday, 600 as Min)).rejects.toThrow(/pinned/i)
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
})
