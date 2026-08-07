import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { ActivitySuggester } from './ActivitySuggester'

let routine: Routine
let workout: Template
let reading: Template
let bread: Template

/** Monday 17:00 — the slot every test aims at unless it says otherwise. */
const MONDAY_17 = 1020 as Min

beforeEach(async () => {
  await db.delete()
  await db.open()
  routine = await repo.createRoutine({ name: 'Week', timezone: 'Europe/Prague' })
  workout = await repo.createTemplate({ name: 'Workout', icon: 'dumbbell', color: '#16A34A', defaultDurationMin: 60 })
  reading = await repo.createTemplate({ name: 'Reading', icon: 'book', color: '#2563EB', defaultDurationMin: 30 })
  bread = await repo.createTemplate({ name: 'Bread run', icon: 'bread', color: '#F97316', defaultDurationMin: 30 })
})

async function renderAt(startMin: Min, props: Partial<Parameters<typeof ActivitySuggester>[0]> = {}) {
  const instances = await db.instances.toArray()
  const templates = await db.templates.toArray()
  const onClose = vi.fn()
  const onCreate = vi.fn()
  const view = render(
    <ActivitySuggester
      routine={routine}
      weekday={0 as Weekday}
      startMin={startMin}
      templates={templates}
      instances={instances}
      onClose={onClose}
      onCreate={onCreate}
      {...props}
    />,
  )
  return { ...view, onClose, onCreate }
}

/** The activity rows, in the order they are offered. */
function rowNames(): string[] {
  return screen.getAllByTestId('suggester-row').map((row) => row.textContent ?? '')
}

async function placed(): Promise<Instance[]> {
  return (await db.instances.toArray()).filter((i) => i.deletedAt === null)
}

describe('ActivitySuggester', () => {
  it('opens with the search field focused, ready to type', async () => {
    await renderAt(MONDAY_17)
    expect(screen.getByRole('textbox', { name: /search/i })).toHaveFocus()
  })

  it('leads with the activity usually done around this time', async () => {
    await repo.addInstance({ routineId: routine.id, templateId: workout.id, weekday: 1 as Weekday, startMin: MONDAY_17 })
    await renderAt(MONDAY_17)
    expect(rowNames()[0]).toMatch(/Workout/)
  })

  it('places the highlighted activity when Enter is pressed', async () => {
    await renderAt(MONDAY_17)
    const second = rowNames()[1]!
    await userEvent.keyboard('{ArrowDown}{Enter}')

    await waitFor(async () => expect(await placed()).toHaveLength(1))
    const [instance] = await placed()
    const template = await db.templates.get(instance!.templateId)
    expect(second).toMatch(new RegExp(template!.name))
    expect(instance).toMatchObject({ weekday: 0, startMin: MONDAY_17, routineId: routine.id })
  })

  it('places an activity when its row is clicked', async () => {
    const { onClose } = await renderAt(MONDAY_17)
    await userEvent.click(screen.getByRole('button', { name: /Reading/ }))

    await waitFor(async () => expect(await placed()).toHaveLength(1))
    expect((await placed())[0]).toMatchObject({ templateId: reading.id, durationMin: 30 })
    expect(onClose).toHaveBeenCalled()
  })

  it('narrows the list to what has been typed', async () => {
    await renderAt(MONDAY_17)
    await userEvent.type(screen.getByRole('textbox', { name: /search/i }), 'rea')
    expect(rowNames()).toHaveLength(2) // Reading, then Bread run
    expect(rowNames()[0]).toMatch(/Reading/)
  })

  it('offers to create what was typed, and does not place anything itself', async () => {
    const { onCreate } = await renderAt(MONDAY_17)
    await userEvent.type(screen.getByRole('textbox', { name: /search/i }), 'Yoga')
    await userEvent.click(screen.getByRole('button', { name: /Create .Yoga./i }))

    expect(onCreate).toHaveBeenCalledWith('Yoga')
    expect(await placed()).toHaveLength(0)
  })

  it('has nothing to create until something is typed', async () => {
    await renderAt(MONDAY_17)
    expect(screen.queryByRole('button', { name: /create/i })).not.toBeInTheDocument()
  })

  it('trims the placement to what is left of the day', async () => {
    // The routine runs to 24:30, so the last slot has half an hour in it — less
    // than Workout's default hour.
    await renderAt(1440 as Min)
    await userEvent.click(screen.getByRole('button', { name: /Workout/ }))

    await waitFor(async () => expect(await placed()).toHaveLength(1))
    expect((await placed())[0]).toMatchObject({ templateId: workout.id, durationMin: 30 })
  })

  it('closes on Escape without placing anything', async () => {
    const { onClose } = await renderAt(MONDAY_17)
    await userEvent.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalled()
    expect(await placed()).toHaveLength(0)
  })

  it('reports the highlighted activity, so the grid can sketch it', async () => {
    const onHighlightChange = vi.fn()
    await renderAt(MONDAY_17, { onHighlightChange })

    await waitFor(() => expect(onHighlightChange).toHaveBeenCalled())
    const first = onHighlightChange.mock.calls.at(-1)![0] as Template
    expect(rowNames()[0]).toMatch(new RegExp(first.name))

    await userEvent.keyboard('{ArrowDown}')
    const second = onHighlightChange.mock.calls.at(-1)![0] as Template
    expect(rowNames()[1]).toMatch(new RegExp(second.name))
  })

  it('keeps the highlight inside the list at either end', async () => {
    await renderAt(MONDAY_17)
    const count = rowNames().length
    expect(bread.id).toBeTruthy() // three activities exist
    await userEvent.keyboard('{ArrowUp}')
    expect(screen.getAllByTestId('suggester-row')[0]).toHaveAttribute('aria-current', 'true')

    await userEvent.keyboard('{ArrowDown}'.repeat(count + 2))
    expect(screen.getAllByTestId('suggester-row')[count - 1]).toHaveAttribute('aria-current', 'true')
  })
})
