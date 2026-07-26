import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { FirstRoutine } from './FirstRoutine'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('FirstRoutine', () => {
  it('offers to make a routine, with no dialog until asked', () => {
    render(<FirstRoutine />)
    expect(screen.getByRole('button', { name: /create your first routine/i })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('creates the first routine, which the planner then has something to render', async () => {
    render(<FirstRoutine />)
    await userEvent.click(screen.getByRole('button', { name: /create your first routine/i }))

    await userEvent.type(screen.getByLabelText('Name'), 'Weekdays')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(async () => {
      const routines = await db.routines.toArray()
      expect(routines).toHaveLength(1)
      expect(routines[0]!.name).toBe('Weekdays')
      // Created active, or the planner would still have nothing to show.
      expect(routines[0]!.isActive).toBe(true)
    })
  })

  it('comes with the starter activities, so the palette is not empty', async () => {
    render(<FirstRoutine />)
    await userEvent.click(screen.getByRole('button', { name: /create your first routine/i }))
    await userEvent.type(screen.getByLabelText('Name'), 'Weekdays')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(async () => expect(await db.routines.count()).toBe(1))
    // Sorted by sortIndex: Dexie returns rows by primary key, which is a uuid.
    const names = (await db.templates.toArray())
      .sort((a, b) => a.sortIndex - b.sortIndex)
      .map((t) => t.name)
    expect(names).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Work'])
    // Activities only — nothing is placed into the week for them.
    expect(await db.instances.count()).toBe(0)
  })

  it('closes the dialog on cancel, leaving nothing behind', async () => {
    render(<FirstRoutine />)
    await userEvent.click(screen.getByRole('button', { name: /create your first routine/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await db.routines.count()).toBe(0)
  })
})
