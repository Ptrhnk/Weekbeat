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
    <RoutineSettings
      routine={routine}
      canDelete
      zebra
      onZebraChange={vi.fn()}
      onClose={vi.fn()}
      onDelete={vi.fn()}
      onNew={vi.fn()}
      {...props}
    />,
  )
}

describe('RoutineSettings', () => {
  it('shows the current bounds as times', () => {
    view()
    expect((screen.getByLabelText('Day starts') as HTMLInputElement).value).toBe('09:00')
    expect((screen.getByLabelText('Day ends') as HTMLInputElement).value).toBe('00:30')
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

  it('keeps the phone suggester off the desktop panel', () => {
    view()
    expect(screen.queryByLabelText('Phone suggester')).not.toBeInTheDocument()
  })

  it('autosaves the suggester mode on a phone', async () => {
    // `usePhoneLayout` reads matchMedia; the setup file reports desktop, so a
    // phone viewport has to be stated here.
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      matches: query === '(max-width: 768px)',
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList)

    view()
    await userEvent.selectOptions(screen.getByLabelText('Phone suggester'), 'pick-template')
    await waitFor(async () => expect((await db.routines.get(routine.id))?.suggesterMode).toBe('pick-template'))
  })

  it('splits the panel into Routine and Sharing tabs', async () => {
    view()
    expect(screen.getByRole('tab', { name: 'Routine' })).toHaveAttribute('aria-selected', 'true')
    // Sharing starts hidden behind its tab.
    expect(screen.queryByLabelText('Calendar feed')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Sharing' }))
    expect(screen.getByRole('tab', { name: 'Sharing' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Calendar feed')).toBeInTheDocument()
    // …and the routine fields step aside while it is showing.
    expect(screen.queryByLabelText('Day starts')).not.toBeInTheDocument()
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

  it('exports the routine as a file that can come back', async () => {
    ;(URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x'
    ;(URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {}
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const spy = vi.spyOn(repo, 'exportRoutineFile')

    view()
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    await waitFor(() => expect(spy).toHaveBeenCalledWith(routine.id))
    // Named after the routine, not after the blob.
    await waitFor(() => expect(click.mock.instances[0] as HTMLAnchorElement | undefined)
      .toHaveAttribute('download', 'Summer 2026.weekbeat.json'))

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

    rerender(
      <RoutineSettings routine={routine} canDelete zebra onZebraChange={vi.fn()}
        onClose={vi.fn()} onDelete={onDelete} onNew={vi.fn()} />,
    )
    screen.getByRole('button', { name: /delete routine/i }).click()
    expect(onDelete).toHaveBeenCalled()
  })
})

describe('RoutineSettings hour bands', () => {
  it('carries the zebra preference, which left the routine bar', async () => {
    const onZebraChange = vi.fn()
    view({ zebra: true, onZebraChange })

    expect(screen.getByRole('button', { name: 'Banded' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Plain' }))
    expect(onZebraChange).toHaveBeenCalledWith(false)
  })
})

describe('RoutineSettings appearance', () => {
  it('switches the app shade and remembers it on this device', async () => {
    localStorage.clear()
    view()
    await userEvent.click(screen.getByRole('tab', { name: 'Appearance' }))
    await userEvent.click(screen.getByRole('button', { name: /Graphite/ }))
    expect(document.documentElement.dataset.shade).toBe('graphite')
    expect(localStorage.getItem('calendizer:shade')).toBe('graphite')
    expect(screen.getByRole('button', { name: /Graphite/ })).toHaveAttribute('aria-pressed', 'true')
  })
})
