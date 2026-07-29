import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyncState } from '@/app/useSync'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import { PhoneBar } from './PhoneBar'

let routine: Routine

beforeEach(async () => {
  await db.delete()
  await db.open()
  routine = await repo.createRoutine({ name: 'Summer 2026' })
})

const sync = (over: Partial<SyncState> = {}): SyncState => ({
  session: null,
  configured: true,
  signIn: vi.fn(),
  signInWithGithub: vi.fn(),
  signOut: vi.fn(),
  syncNow: vi.fn(),
  pendingClaim: null,
  resolveClaim: vi.fn(),
  ...over,
} as SyncState)

function view(props: Partial<Parameters<typeof PhoneBar>[0]> = {}) {
  const handlers = {
    onOpenRoutines: vi.fn(),
    onOpenSettings: vi.fn(),
    onOpenAbout: vi.fn(),
  }
  render(<PhoneBar routine={routine} sync={sync()} {...handlers} {...props} />)
  return handlers
}

describe('PhoneBar', () => {
  it('names the routine and opens the picker from it', async () => {
    const { onOpenRoutines } = view()
    const button = screen.getByRole('button', { name: `Routine: ${routine.name}` })
    expect(button).toHaveTextContent('Summer 2026')

    await userEvent.click(button)
    expect(onOpenRoutines).toHaveBeenCalled()
  })

  it('offers the way into an account, which the phone had no route to at all', async () => {
    view()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('reaches settings and About', async () => {
    const { onOpenSettings, onOpenAbout } = view()
    await userEvent.click(screen.getByRole('button', { name: 'Routine settings' }))
    expect(onOpenSettings).toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'About Weekbeat' }))
    expect(onOpenAbout).toHaveBeenCalled()
  })

  it('says nothing about accounts when sync is not configured', () => {
    view({ sync: sync({ configured: false }) })
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument()
    // The rest of the bar still stands.
    expect(screen.getByRole('button', { name: `Routine: ${routine.name}` })).toBeInTheDocument()
  })
})
