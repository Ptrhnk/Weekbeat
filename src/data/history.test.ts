import { beforeEach, describe, expect, it } from 'vitest'
import type { Min, Weekday } from '@/domain/types'
import { db } from './db'
import { clearHistory, getState, record, recordStep, redo, subscribe, undo, undoStep } from './history'
import * as log from './practiceLog'
import * as repo from './repo'
import { sync, type Snapshot, type SyncBackend } from './sync/engine'

beforeEach(async () => {
  await db.delete()
  await db.open()
  localStorage.clear()
  clearHistory()
})

/** As after a push: nothing left for sync to send. */
async function synced() {
  await db.routines.toCollection().modify({ dirty: false })
  await db.templates.toCollection().modify({ dirty: false })
  await db.instances.toCollection().modify({ dirty: false })
  await db.logEntries.toCollection().modify({ dirty: false })
}

async function fixture() {
  const routine = await repo.createRoutine({ name: 'Week', timezone: 'Europe/Prague' })
  const template = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000000', defaultDurationMin: 30 })
  const instance = await repo.addInstance({
    routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
  })
  await synced()
  return { routine, template, instance }
}

const row = async (id: string) => (await db.instances.get(id))!
const startOf = async (id: string) => (await row(id)).startMin

const empty = (): Snapshot => ({ templates: [], routines: [], instances: [], logEntries: [] })
/** A server that takes every push and hands back `pulled`. */
function server(pulled: Partial<Snapshot> = {}): SyncBackend {
  return {
    async push(rows) { return rows },
    async pull() { return { rows: { ...empty(), ...pulled }, watermark: 1 } },
  }
}

const NOTHING = { undoLabel: null, redoLabel: null, topId: null }

describe('undo and redo', () => {
  it('undoes a move and redoes it', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    expect(await startOf(instance.id)).toBe(630)
    await undo()
    expect(await startOf(instance.id)).toBe(600)
    await redo()
    expect(await startOf(instance.id)).toBe(630)
  })

  it('sync clearing dirty flags after an edit is not a step', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    await sync(server(), 'user-1')
    expect((await row(instance.id)).dirty).toBe(false)
    await undo()
    expect(await startOf(instance.id)).toBe(600)
    expect(getState().undoLabel).toBeNull()
  })

  it('two moves fired back to back undo one at a time', async () => {
    const { instance } = await fixture()
    await Promise.all([
      record('Move', () => repo.moveInstances([instance.id], 0, 30)),
      record('Move', () => repo.moveInstances([instance.id], 0, 30)),
    ])
    expect(await startOf(instance.id)).toBe(660)
    await undo()
    expect(await startOf(instance.id)).toBe(630)
    await undo()
    expect(await startOf(instance.id)).toBe(600)
  })

  it('an undo asked for while an action is saving applies to that action', async () => {
    const { instance } = await fixture()
    await Promise.all([record('Move', () => repo.moveInstances([instance.id], 0, 30)), undo()])
    expect(await startOf(instance.id)).toBe(600)
    expect(getState().redoLabel).toBe('Move')
  })

  it('undo leaves rows a pull brought in alone', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    const moved = await row(instance.id)
    const later = Date.now() + 1000
    await sync(server({
      instances: [
        { ...moved, id: 'remote-1', weekday: 3 as Weekday, updatedAt: later, dirty: false },
        { ...moved, note: 'From the phone', updatedAt: later, dirty: false },
      ],
    }), 'user-1')
    await undo()
    expect(await startOf(instance.id)).toBe(600)
    expect((await row(instance.id)).note).toBe('From the phone')
    expect((await row('remote-1')).deletedAt).toBeNull()
  })

  it('a practice log entry added after a step is untouched by undo', async () => {
    const { template, instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    const entry = await log.addLogEntry(template.id, '2026-12-01', 'Notes')
    await undo()
    expect(await startOf(instance.id)).toBe(600)
    expect((await db.logEntries.get(entry.id))!.deletedAt).toBeNull()
  })

  it('undo of a created row soft-deletes it, redo brings it back', async () => {
    const { routine, template } = await fixture()
    const added = await record('Add session', () => repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 2 as Weekday, startMin: 660 as Min,
    }))
    await undo()
    expect((await row(added.id)).deletedAt).not.toBeNull()
    expect((await row(added.id)).dirty).toBe(true)
    await redo()
    expect((await row(added.id)).deletedAt).toBeNull()
  })

  it('undo writes only rows the step changed, with a fresh stamp', async () => {
    const { routine, template, instance } = await fixture()
    const other = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    const movedAt = (await row(instance.id)).updatedAt
    await synced()
    await new Promise((resolve) => setTimeout(resolve, 2))
    await undo()
    expect((await row(instance.id)).dirty).toBe(true)
    expect((await row(instance.id)).updatedAt).toBeGreaterThan(movedAt)
    expect((await row(other.id)).dirty).toBe(false)
    expect((await db.templates.get(template.id))!.dirty).toBe(false)
    expect((await db.routines.get(routine.id))!.dirty).toBe(false)
  })

  it('undo restores a removed key and removes an added one', async () => {
    const { instance } = await fixture()
    await record('Edit note', () => repo.setInstanceNote(instance.id, 'Bring shoes'))
    await undo()
    expect('note' in (await row(instance.id))).toBe(false)
    await redo()
    expect((await row(instance.id)).note).toBe('Bring shoes')
    await record('Edit note', () => repo.setInstanceNote(instance.id, ''))
    expect('note' in (await row(instance.id))).toBe(false)
    await undo()
    expect((await row(instance.id)).note).toBe('Bring shoes')
  })

  it('undoing an activity deletion brings back its sessions and log, not ones deleted before', async () => {
    const { routine, template, instance } = await fixture()
    const byHand = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteInstance(byHand.id)
    const kept = await log.addLogEntry(template.id, '2026-12-01', 'Kept')
    const dropped = await log.addLogEntry(template.id, '2026-11-30', 'Dropped')
    await log.deleteLogEntry(dropped.id)

    await record('Delete activity', () => repo.deleteTemplate(template.id))
    await undo()

    expect((await db.templates.get(template.id))!.deletedAt).toBeNull()
    expect((await row(instance.id)).deletedAt).toBeNull()
    expect((await row(byHand.id)).deletedAt).not.toBeNull()
    expect((await db.logEntries.get(kept.id))!.deletedAt).toBeNull()
    expect((await db.logEntries.get(dropped.id))!.deletedAt).not.toBeNull()
  })
})

describe('what makes a step', () => {
  it('an action that changes nothing records no step', async () => {
    const { template } = await fixture()
    const { stepId } = await recordStep('Edit activity', () => repo.updateTemplate(template.id, { name: 'Talk' }))
    expect(stepId).toBeNull()
    expect(getState().undoLabel).toBeNull()
  })

  it('an action that throws records nothing and writes nothing', async () => {
    const { template } = await fixture()
    await expect(record('Edit activity', async () => {
      await repo.updateTemplate(template.id, { name: 'Speech' })
      throw new Error('boom')
    })).rejects.toThrow('boom')
    expect((await db.templates.get(template.id))!.name).toBe('Talk')
    expect(getState().undoLabel).toBeNull()
  })

  it('a new step clears redo; undo and redo do not', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    await record('Resize', () => repo.resizeInstance(instance.id, 60))
    await undo()
    await undo()
    await redo()
    expect(getState()).toMatchObject({ undoLabel: 'Move', redoLabel: 'Resize' })
    await record('Copy', () => repo.copyInstances([instance.id], 1, 0))
    expect(getState()).toMatchObject({ undoLabel: 'Copy', redoLabel: null })
  })

  it('a nested record joins the outer step', async () => {
    const { instance } = await fixture()
    await record('Outer', async () => {
      await repo.moveInstances([instance.id], 0, 30)
      await record('Inner', () => repo.resizeInstance(instance.id, 60))
    })
    expect(getState().undoLabel).toBe('Outer')
    await undo()
    expect(await row(instance.id)).toMatchObject({ startMin: 600, durationMin: 30 })
    expect(getState().undoLabel).toBeNull()
  })

  it('undoStep only undoes the latest step', async () => {
    const { instance } = await fixture()
    const { stepId } = await recordStep('Move', () => repo.moveInstances([instance.id], 0, 30))
    await record('Resize', () => repo.resizeInstance(instance.id, 60))
    expect(await undoStep(stepId!)).toBeNull()
    expect(await row(instance.id)).toMatchObject({ startMin: 630, durationMin: 60 })
    await undo()
    expect((await undoStep(stepId!))?.label).toBe('Move')
    expect(await startOf(instance.id)).toBe(600)
  })

  it('keeps the newest 100 steps', async () => {
    const { instance } = await fixture()
    for (let i = 0; i <= 100; i++) await record('Edit note', () => repo.setInstanceNote(instance.id, `n${i}`))
    let undone = 0
    while (await undo()) undone++
    expect(undone).toBe(100)
    expect((await row(instance.id)).note).toBe('n0')
  })

  it('subscribers hear each change, and the state is the same object until then', async () => {
    const { instance } = await fixture()
    let heard = 0
    const stop = subscribe(() => { heard++ })
    const before = getState()
    expect(getState()).toBe(before)
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    expect(heard).toBe(1)
    expect(getState()).toEqual({ undoLabel: 'Move', redoLabel: null, topId: expect.any(Number) })
    stop()
  })
})

describe('routines on screen', () => {
  it('switching routines is not a step, and undo returns to the routine of the change', async () => {
    const { routine: a, instance } = await fixture()
    const b = await repo.createRoutine({ name: 'Other', timezone: 'Europe/Prague' })
    await repo.setActiveRoutine(a.id)
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    await record('Switch', () => repo.setActiveRoutine(b.id))
    expect(getState().undoLabel).toBe('Move')
    await undo()
    expect(await startOf(instance.id)).toBe(600)
    expect((await db.routines.get(a.id))!.isActive).toBe(true)
    expect((await db.routines.get(b.id))!.isActive).toBe(false)
  })

  it('undo of a new routine goes back to the previous one; redo returns to it', async () => {
    const { routine: a } = await fixture()
    const b = await record('New routine', () => repo.createRoutine({ name: 'Summer', timezone: 'Europe/Prague' }))
    await undo()
    expect(await db.routines.get(b.id)).toMatchObject({ isActive: false, deletedAt: expect.any(Number) })
    expect((await db.routines.get(a.id))!.isActive).toBe(true)
    await redo()
    expect(await db.routines.get(b.id)).toMatchObject({ isActive: true, deletedAt: null })
    expect((await db.routines.get(a.id))!.isActive).toBe(false)
  })

  it('a template-only step does not switch routines', async () => {
    const { routine: a, template } = await fixture()
    const b = await repo.createRoutine({ name: 'Other', timezone: 'Europe/Prague' })
    await repo.setActiveRoutine(a.id)
    await record('Edit activity', () => repo.updateTemplate(template.id, { name: 'Speech' }))
    await repo.setActiveRoutine(b.id)
    await undo()
    expect((await db.templates.get(template.id))!.name).toBe('Talk')
    expect((await db.routines.get(b.id))!.isActive).toBe(true)
    expect((await db.routines.get(a.id))!.isActive).toBe(false)
  })

  it("undo keeps a live routine active when the step's routine was deleted elsewhere", async () => {
    const { routine: a, instance } = await fixture()
    const b = await repo.createRoutine({ name: 'Other', timezone: 'Europe/Prague' })
    await repo.setActiveRoutine(a.id)
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    // Another device deleted A, and nothing active arrived with it.
    const pulled = (await db.routines.get(a.id))!
    await db.routines.put({ ...pulled, deletedAt: Date.now(), isActive: false })
    await undo()
    const live = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    expect(live.filter((r) => r.isActive).map((r) => r.id)).toEqual([b.id])
  })
})

describe('local data erased', () => {
  it('clearing local data empties history', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    await repo.clearLocalData()
    expect(getState()).toEqual(NOTHING)
    expect(await undo()).toBeNull()
    expect(await db.instances.count()).toBe(0)
  })

  it('claiming local data empties history', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    await repo.claimLocalData(await repo.snapshotLocalIds())
    expect(getState()).toEqual(NOTHING)
  })

  it('sign-out while an undo is in flight leaves no step behind', async () => {
    const { instance } = await fixture()
    await record('Move', () => repo.moveInstances([instance.id], 0, 30))
    await Promise.all([undo(), repo.clearLocalData()])
    expect(getState()).toEqual(NOTHING)
    expect(await db.instances.count()).toBe(0)
  })
})
