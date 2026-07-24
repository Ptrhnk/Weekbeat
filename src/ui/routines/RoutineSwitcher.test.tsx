import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import { RoutineSwitcher } from './RoutineSwitcher'

let routines: Routine[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  await repo.createRoutine({ name: 'Winter' })
  routines = await db.routines.toArray()
})

describe('RoutineSwitcher', () => {
  it('lists every routine with the active one selected', () => {
    const active = routines.find((r) => r.isActive)!
    render(<RoutineSwitcher routines={routines} active={active} onOpenSettings={vi.fn()} onNew={vi.fn()} />)
    const select = screen.getByLabelText('Routine') as HTMLSelectElement
    expect(select.value).toBe(active.id)
    expect(screen.getByRole('option', { name: 'Default' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Winter' })).toBeInTheDocument()
  })

  it('opens the new-routine modal via onNew', async () => {
    const active = routines.find((r) => r.isActive)!
    const onNew = vi.fn()
    render(<RoutineSwitcher routines={routines} active={active} onOpenSettings={vi.fn()} onNew={onNew} />)
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(onNew).toHaveBeenCalled()
  })

  it('switches the active routine', async () => {
    const active = routines.find((r) => r.isActive)!
    const other = routines.find((r) => !r.isActive)!
    render(<RoutineSwitcher routines={routines} active={active} onOpenSettings={vi.fn()} onNew={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Routine'), other.id)
    await waitFor(async () => expect((await db.routines.get(other.id))?.isActive).toBe(true))
  })

  it('duplicates the active routine along with its instances', async () => {
    const active = routines.find((r) => r.name === 'Default')!
    await repo.setActiveRoutine(active.id)
    const refreshed = await db.routines.toArray()
    render(<RoutineSwitcher routines={refreshed} active={(await db.routines.get(active.id))!} onOpenSettings={vi.fn()} onNew={vi.fn()} />)

    vi.spyOn(window, 'prompt').mockReturnValue('Summer')
    await userEvent.click(screen.getByRole('button', { name: /duplicate/i }))

    await waitFor(async () => {
      const copy = (await db.routines.toArray()).find((r) => r.name === 'Summer')
      expect(copy).toBeDefined()
      const copied = await db.instances.where('routineId').equals(copy!.id).count()
      expect(copied).toBe(31)
    })
  })
})
