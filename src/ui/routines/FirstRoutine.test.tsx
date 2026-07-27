import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import type { SyncState } from '@/app/useSync'
import { FIRST_ROUTINE_NAME, FirstRoutine } from './FirstRoutine'

function sync(over: Partial<SyncState> = {}): SyncState {
  return {
    session: null,
    configured: true,
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signInWithGithub: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
    syncNow: vi.fn().mockResolvedValue(undefined),
    ...over,
  } as SyncState
}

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

  it('offers sign-in, so an existing library is reachable without making one', async () => {
    // The routine bar's sign-in does not exist until a routine does. Without
    // this, somebody who already has a week has to create a throwaway routine
    // and a set of starter activities before they can pull down the real ones.
    render(<FirstRoutine sync={sync()} />)
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }))

    expect(screen.getByRole('dialog', { name: 'Sign in to sync' })).toBeInTheDocument()
    // Nothing was created on the way there.
    expect(await db.routines.count()).toBe(0)
    expect(await db.templates.count()).toBe(0)
  })

  it('hides sign-in when sync is unconfigured or already signed in', () => {
    const { rerender } = render(<FirstRoutine />)
    expect(screen.queryByRole('button', { name: /^sign in$/i })).not.toBeInTheDocument()

    rerender(<FirstRoutine sync={sync({ configured: false })} />)
    expect(screen.queryByRole('button', { name: /^sign in$/i })).not.toBeInTheDocument()

    rerender(<FirstRoutine sync={sync({ session: { user: {} } as never })} />)
    expect(screen.queryByRole('button', { name: /^sign in$/i })).not.toBeInTheDocument()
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
