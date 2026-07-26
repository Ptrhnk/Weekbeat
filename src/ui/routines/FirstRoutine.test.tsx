import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { FIRST_ROUTINE_NAME, FirstRoutine } from './FirstRoutine'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const cta = () => screen.getByRole('button', { name: /create your first routine/i })

describe('FirstRoutine', () => {
  it('creates the routine outright, with no dialog to fill in', async () => {
    render(<FirstRoutine />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(cta())

    await waitFor(async () => {
      const routines = await db.routines.toArray()
      expect(routines).toHaveLength(1)
      expect(routines[0]!.name).toBe(FIRST_ROUTINE_NAME)
      // Active, or the planner would still have nothing to render.
      expect(routines[0]!.isActive).toBe(true)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('takes the default day and season, both editable afterwards', async () => {
    render(<FirstRoutine />)
    await userEvent.click(cta())

    await waitFor(async () => {
      const routine = (await db.routines.toArray())[0]!
      expect(routine.dayStart).toBe(540)  // 09:00
      expect(routine.dayEnd).toBe(1470)   // 00:30
      expect(routine.season).toBeDefined()
    })
  })

  it('comes with the starter activities, so the palette is not empty', async () => {
    render(<FirstRoutine />)
    await userEvent.click(cta())

    await waitFor(async () => expect(await db.routines.count()).toBe(1))
    // Sorted by sortIndex: Dexie returns rows by primary key, which is a uuid.
    const names = (await db.templates.toArray())
      .sort((a, b) => a.sortIndex - b.sortIndex)
      .map((t) => t.name)
    expect(names).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Work'])
    // Activities only — nothing is placed into the week for them.
    expect(await db.instances.count()).toBe(0)
  })

  it('makes one routine however fast the button is pressed', async () => {
    render(<FirstRoutine />)
    // The planner only replaces this screen once the live query catches up, so
    // the button stays on screen for a moment after the first press.
    const button = cta()
    await userEvent.click(button)
    await userEvent.click(button)
    await userEvent.click(button)

    await waitFor(async () => expect(await db.routines.count()).toBe(1))
    expect(await db.templates.count()).toBe(4)
  })
})
