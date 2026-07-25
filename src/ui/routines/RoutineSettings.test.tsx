import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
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

function view(props: Partial<Parameters<typeof RoutineSettings>[0]> = {}) {
  return render(
    <RoutineSettings routine={routine} canDelete onClose={vi.fn()} onDelete={vi.fn()} {...props} />,
  )
}

describe('RoutineSettings', () => {
  it('shows the current bounds as times', () => {
    view()
    expect((screen.getByLabelText('Day starts') as HTMLInputElement).value).toBe('09:00')
    expect((screen.getByLabelText('Day ends') as HTMLInputElement).value).toBe('00:30')
  })

  it('autosaves the icon style on click', async () => {
    view()
    await userEvent.click(screen.getByRole('button', { name: 'Monochrome' }))
    await waitFor(async () => expect((await db.routines.get(routine.id))?.iconStyle).toBe('mono'))
  })

  it('steps the day start down in 30-minute increments and saves', async () => {
    view()
    await userEvent.click(screen.getByRole('button', { name: 'Day starts down' }))
    await waitFor(async () => expect((await db.routines.get(routine.id))?.dayStart).toBe(510)) // 08:30
    expect((screen.getByLabelText('Day starts') as HTMLInputElement).value).toBe('08:30')
  })

  it('allows a day end past midnight', async () => {
    view()
    await userEvent.click(screen.getByRole('button', { name: 'Day ends up' })) // 1470 → 1500
    await waitFor(async () => expect((await db.routines.get(routine.id))?.dayEnd).toBe(1500))
    expect((screen.getByLabelText('Day ends') as HTMLInputElement).value).toBe('01:00')
  })

  it('autosaves the suggester mode', async () => {
    view()
    await userEvent.selectOptions(screen.getByLabelText('Phone suggester'), 'pick-template')
    await waitFor(async () => expect((await db.routines.get(routine.id))?.suggesterMode).toBe('pick-template'))
  })

  it('exports the routine as an .ics download', async () => {
    const spy = vi.spyOn(repo, 'routineIcs').mockResolvedValue('BEGIN:VCALENDAR')
    ;(URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x'
    ;(URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {}
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    view()
    await userEvent.click(screen.getByRole('button', { name: /export \.ics/i }))
    expect(spy).toHaveBeenCalledWith(routine.id)

    spy.mockRestore()
    click.mockRestore()
  })

  it('moves the routine to the other season, saving immediately', async () => {
    view()
    // The seeded routine is a summer one.
    expect(screen.getByRole('button', { name: 'Summer' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Winter' }))

    await waitFor(async () => expect((await db.routines.get(routine.id))?.season).toBe('winter'))
    expect(screen.getByRole('button', { name: 'Winter' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers delete only when another routine can take over', () => {
    const onDelete = vi.fn()
    const { rerender } = view({ canDelete: false, onDelete })
    expect(screen.queryByRole('button', { name: /delete routine/i })).not.toBeInTheDocument()

    rerender(<RoutineSettings routine={routine} canDelete onClose={vi.fn()} onDelete={onDelete} />)
    screen.getByRole('button', { name: /delete routine/i }).click()
    expect(onDelete).toHaveBeenCalled()
  })
})
