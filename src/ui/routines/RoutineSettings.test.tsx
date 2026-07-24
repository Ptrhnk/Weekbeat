import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Routine } from '@/domain/types'
import { RoutineSettings } from './RoutineSettings'

let routine: Routine

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
})

describe('RoutineSettings', () => {
  it('shows the current bounds as times', () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    expect((screen.getByLabelText('Day starts') as HTMLInputElement).value).toBe('08:00')
    expect((screen.getByLabelText('Day ends') as HTMLInputElement).value).toBe('00:00')
  })

  it('toggles the icon style to monochrome and saves it', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Monochrome' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.routines.get(routine.id))?.iconStyle).toBe('mono'))
  })

  it('saves a new day start', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('Day starts'))
    await userEvent.type(screen.getByLabelText('Day starts'), '07:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.routines.get(routine.id))?.dayStart).toBe(420))
  })

  it('saves a per-day override', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('So starts'))
    await userEvent.type(screen.getByLabelText('So starts'), '10:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => {
      expect((await db.routines.get(routine.id))?.dayOverrides[5]?.start).toBe(600)
    })
  })

  it('rejects a day end at or before the day start', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('Day ends'))
    await userEvent.type(screen.getByLabelText('Day ends'), '07:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/after the day start/i)
    expect((await db.routines.get(routine.id))?.dayEnd).toBe(1440)
  })

  it('reports a malformed per-day override instead of silently failing', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('So starts'), '9')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/HH:MM/i)
    expect((await db.routines.get(routine.id))?.dayOverrides[5]).toBeUndefined()
  })

  it('switches the suggester mode', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Phone suggester'), 'pick-template')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => {
      expect((await db.routines.get(routine.id))?.suggesterMode).toBe('pick-template')
    })
  })
})
