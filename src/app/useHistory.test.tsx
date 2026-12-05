import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { clearHistory, record } from '@/data/history'
import * as repo from '@/data/repo'
import type { Min, Weekday } from '@/domain/types'
import { useUi } from './store'
import { undo, useHistory } from './useHistory'

beforeEach(async () => {
  await db.delete()
  await db.open()
  clearHistory()
  useUi.setState({ editing: { kind: 'none' }, selection: [], anchorId: null, dragShift: null })
})

afterEach(() => {
  document.body.replaceChildren()
})

async function fixture() {
  const routine = await repo.createRoutine({ name: 'Week', timezone: 'Europe/Prague' })
  const template = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#000000', defaultDurationMin: 30 })
  const instance = await repo.addInstance({
    routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
  })
  return { routine, template, instance }
}

const startOf = async (id: string) => (await db.instances.get(id))!.startMin
const move = (id: string) => record('Move', () => repo.moveInstances([id], 0, 30))

function press(key: string, mods: { meta?: boolean; ctrl?: boolean; shift?: boolean } = {}) {
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key, metaKey: mods.meta ?? false, ctrlKey: mods.ctrl ?? false, shiftKey: mods.shift ?? false, bubbles: true,
    }))
  })
}

/** Whatever a key press started has finished: history runs one thing at a time. */
const settled = () => record('Nothing', async () => {})

describe('keys', () => {
  it('Cmd+Z undoes, Cmd+Shift+Z and Ctrl+Y redo', async () => {
    const { instance } = await fixture()
    renderHook(() => useHistory())
    await move(instance.id)

    press('z', { meta: true })
    await waitFor(async () => expect(await startOf(instance.id)).toBe(600))
    press('Z', { meta: true, shift: true })
    await waitFor(async () => expect(await startOf(instance.id)).toBe(630))
    press('z', { ctrl: true })
    await waitFor(async () => expect(await startOf(instance.id)).toBe(600))
    press('y', { ctrl: true })
    await waitFor(async () => expect(await startOf(instance.id)).toBe(630))
  })

  it('Cmd+Z with the caret in a text field is left to the field', async () => {
    const { instance } = await fixture()
    renderHook(() => useHistory())
    await move(instance.id)
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()

    press('z', { meta: true })
    await settled()
    expect(await startOf(instance.id)).toBe(630)
  })

  it('Cmd+Z waits while a dialog covers the week', async () => {
    const { instance } = await fixture()
    renderHook(() => useHistory())
    await move(instance.id)

    act(() => useUi.getState().open({ kind: 'routine-settings' }))
    press('z', { meta: true })
    await settled()
    expect(await startOf(instance.id)).toBe(630)

    act(() => useUi.getState().open({ kind: 'instance', instanceId: instance.id }))
    press('z', { meta: true })
    await waitFor(async () => expect(await startOf(instance.id)).toBe(600))
  })
})

describe('after an undo', () => {
  it('the panel of a session that is still there stays open', async () => {
    const { instance } = await fixture()
    await move(instance.id)
    act(() => useUi.getState().open({ kind: 'instance', instanceId: instance.id }))
    await undo()
    expect(useUi.getState().editing).toEqual({ kind: 'instance', instanceId: instance.id })
  })

  it('the panel of a session it removed closes, and the selection lets go of it', async () => {
    const { routine, template, instance } = await fixture()
    const added = await record('Add session', () => repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    }))
    act(() => useUi.getState().open({ kind: 'instance', instanceId: added.id }))
    await undo()
    expect(useUi.getState().editing).toEqual({ kind: 'none' })

    const copies = await record('Copy', () => repo.copyInstances([instance.id], 2, 0))
    act(() => useUi.getState().setSelection([instance.id, ...copies]))
    await undo()
    expect(useUi.getState().selection).toEqual([instance.id])
  })

  it('a drag shift still settling is cleared', async () => {
    const { instance } = await fixture()
    await move(instance.id)
    act(() => useUi.getState().setDragShift({
      ids: [instance.id], dWeekday: 0, dStart: 30, settling: { [instance.id]: { weekday: 0, startMin: 630 } },
    }))
    await undo()
    expect(useUi.getState().dragShift).toBeNull()
  })
})

describe('button state', () => {
  it('canUndo, canRedo and the labels follow the history', async () => {
    const { instance } = await fixture()
    const { result } = renderHook(() => useHistory())
    expect(result.current).toMatchObject({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null })

    await act(() => move(instance.id))
    expect(result.current).toMatchObject({ canUndo: true, canRedo: false, undoLabel: 'Move' })

    act(() => result.current.undo())
    await waitFor(() => expect(result.current).toMatchObject({ canUndo: false, canRedo: true, redoLabel: 'Move' }))
  })
})
