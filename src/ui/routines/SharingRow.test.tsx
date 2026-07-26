import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Routine } from '@/domain/types'
import { SharingRow } from './SharingRow'

vi.mock('@/data/supabase', () => ({
  functionsBaseUrl: 'https://example.supabase.co/functions/v1',
  supabase: null,
  syncConfigured: false,
}))

let routine: Routine
let writeText: ReturnType<typeof vi.fn>

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!

  writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
})

afterEach(() => vi.restoreAllMocks())

describe('SharingRow', () => {
  it('builds both feed links from the routine token', () => {
    render(<SharingRow routine={routine} />)
    const base = 'https://example.supabase.co/functions/v1'
    expect((screen.getByLabelText('Calendar feed') as HTMLInputElement).value)
      .toBe(`${base}/ics/${routine.publicToken}`)
    expect((screen.getByLabelText('Now feed') as HTMLInputElement).value)
      .toBe(`${base}/now/${routine.publicToken}`)
  })

  it('copies a link to the clipboard', async () => {
    render(<SharingRow routine={routine} />)
    await userEvent.click(screen.getByRole('button', { name: 'copy Calendar feed link' }))
    expect(writeText).toHaveBeenCalledWith(
      `https://example.supabase.co/functions/v1/ics/${routine.publicToken}`,
    )
  })

  it('survives a clipboard the browser refuses', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    render(<SharingRow routine={routine} />)
    // The field stays readable so the link can still be selected by hand.
    await userEvent.click(screen.getByRole('button', { name: 'copy Now feed link' }))
    expect((screen.getByLabelText('Now feed') as HTMLInputElement).value).toContain('/now/')
  })

  it('rotates the token only after confirmation, and rebuilds the links', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<SharingRow routine={routine} />)
    const before = routine.publicToken

    await userEvent.click(screen.getByRole('button', { name: /rotate links/i }))
    expect((await db.routines.get(routine.id))?.publicToken).toBe(before)

    confirm.mockReturnValue(true)
    await userEvent.click(screen.getByRole('button', { name: /rotate links/i }))

    await waitFor(async () => {
      const after = (await db.routines.get(routine.id))!.publicToken
      expect(after).not.toBe(before)
      expect((screen.getByLabelText('Calendar feed') as HTMLInputElement).value).toContain(after)
    })
  })
})

describe('SharingRow without a configured project', () => {
  it('explains itself instead of offering links that go nowhere', async () => {
    vi.resetModules()
    vi.doMock('@/data/supabase', () => ({
      functionsBaseUrl: null, supabase: null, syncConfigured: false,
    }))
    const { SharingRow: Unconfigured } = await import('./SharingRow')

    render(<Unconfigured routine={routine} />)
    expect(screen.queryByLabelText('Calendar feed')).not.toBeInTheDocument()
    expect(screen.getByText(/VITE_SUPABASE_URL/)).toBeInTheDocument()
  })
})
