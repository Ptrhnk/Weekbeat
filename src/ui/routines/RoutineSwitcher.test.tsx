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

function renderBar(active: Routine, props: Partial<Parameters<typeof RoutineSwitcher>[0]> = {}) {
  return render(
    <RoutineSwitcher
      active={active}
      ordered={routines}
      onNew={vi.fn()}
      onOpenOverview={vi.fn()}
      onOpenAbout={vi.fn()}
      {...props}
    />,
  )
}

describe('RoutineSwitcher', () => {
  it('names the active routine in the bar', () => {
    const active = routines.find((r) => r.isActive)!
    renderBar(active)
    expect(screen.getByRole('button', { name: `Routine: ${active.name}` })).toHaveTextContent(active.name)
  })

  it('opens the tile overview from the routine name', async () => {
    const active = routines.find((r) => r.isActive)!
    const onOpenOverview = vi.fn()
    renderBar(active, { onOpenOverview })
    await userEvent.click(screen.getByRole('button', { name: `Routine: ${active.name}` }))
    expect(onOpenOverview).toHaveBeenCalled()
  })

  it('opens About from the logo', async () => {
    const onOpenAbout = vi.fn()
    renderBar(routines.find((r) => r.isActive)!, { onOpenAbout })
    await userEvent.click(screen.getByRole('button', { name: 'About Weekbeat' }))
    expect(onOpenAbout).toHaveBeenCalled()
  })

  it('opens the new-routine modal via onNew', async () => {
    const active = routines.find((r) => r.isActive)!
    const onNew = vi.fn()
    renderBar(active, { onNew })
    await userEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(onNew).toHaveBeenCalled()
  })

  it('duplicates the active routine along with its instances', async () => {
    const active = routines.find((r) => r.name === 'Summer 2026')!
    await repo.setActiveRoutine(active.id)
    renderBar((await db.routines.get(active.id))!)

    vi.spyOn(window, 'prompt').mockReturnValue('Summer')
    await userEvent.click(screen.getByRole('button', { name: /duplicate/i }))

    await waitFor(async () => {
      const copy = (await db.routines.toArray()).find((r) => r.name === 'Summer')
      expect(copy).toBeDefined()
      const copied = await db.instances.where('routineId').equals(copy!.id).count()
      expect(copied).toBe(66)
    })
  })
})

describe('stepping between routines', () => {
  it('walks to the next and previous without opening the overview', async () => {
    const active = routines[0]!
    renderBar(active)

    await userEvent.click(screen.getByRole('button', { name: 'Next routine' }))
    await waitFor(async () => expect((await db.routines.get(routines[1]!.id))?.isActive).toBe(true))

    // No overview was opened on the way.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('wraps, so a pair flips with one arrow', async () => {
    const last = routines[routines.length - 1]!
    renderBar(last)

    await userEvent.click(screen.getByRole('button', { name: 'Next routine' }))
    await waitFor(async () => expect((await db.routines.get(routines[0]!.id))?.isActive).toBe(true))
  })

  it('hides the arrows when there is nowhere to step', () => {
    renderBar(routines[0]!, { ordered: [routines[0]!] })
    expect(screen.queryByRole('button', { name: 'Next routine' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous routine' })).not.toBeInTheDocument()
  })
})
