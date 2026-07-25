import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import { NewRoutineDialog } from './NewRoutineDialog'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('NewRoutineDialog', () => {
  it('creates a routine with chosen bounds, defaulting to the monochrome icon style', async () => {
    render(<NewRoutineDialog onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Name'), 'Summer')
    await userEvent.click(screen.getByRole('button', { name: 'Day starts down' })) // 480 → 450
    await userEvent.click(screen.getByRole('button', { name: 'Day ends up' }))      // 1410 → 1440
    await userEvent.click(screen.getByRole('button', { name: 'Day ends up' }))      // 1440 → 1470 (past midnight)
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(async () => {
      const made = (await db.routines.toArray()).find((r) => r.name === 'Summer')
      expect(made).toBeDefined()
      expect(made!.dayStart).toBe(450)
      expect(made!.dayEnd).toBe(1470)
      expect(made!.iconStyle).toBe('mono')
    })
  })

  it('starts in the season you are already working in', async () => {
    render(<NewRoutineDialog onClose={vi.fn()} defaultSeason="summer" />)
    expect(screen.getByRole('button', { name: 'Summer' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.type(screen.getByLabelText('Name'), 'Beach')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(async () => {
      const made = (await db.routines.toArray()).find((r) => r.name === 'Beach')
      expect(made?.season).toBe('summer')
    })
  })

  it('lets the season be switched before creating', async () => {
    render(<NewRoutineDialog onClose={vi.fn()} defaultSeason="summer" />)
    await userEvent.type(screen.getByLabelText('Name'), 'Ski')
    await userEvent.click(screen.getByRole('button', { name: 'Winter' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(async () => {
      const made = (await db.routines.toArray()).find((r) => r.name === 'Ski')
      expect(made?.season).toBe('winter')
    })
  })
})
