import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { AboutDialog, buildStamp } from './AboutDialog'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

/** The panel counts local rows on mount, so let that settle before asserting. */
async function renderAbout(onClose = vi.fn()) {
  const view = render(<AboutDialog onClose={onClose} />)
  await settled()
  return view
}

/** Waits for the count to land in the DOM — the panel's only async state. */
async function settled() {
  await waitFor(() => expect(screen.getByText(/routines?\s·/)).toBeInTheDocument())
}

describe('AboutDialog', () => {
  it('names the app and shows which build is running', async () => {
    await renderAbout()
    expect(screen.getByRole('heading', { name: 'Weekbeat' })).toBeInTheDocument()
    expect(screen.getByText('Build')).toBeInTheDocument()
    expect(screen.getByText(buildStamp())).toBeInTheDocument()
    expect(screen.getByText(__BUILD_COMMIT__)).toBeInTheDocument()
  })

  it('falls back to a label when the stamp is not a date', () => {
    expect(buildStamp('not-a-date')).toBe('dev build')
  })

  it('counts what is stored on this device', async () => {
    await repo.createRoutine({ name: 'Summer' })
    await repo.createStarterActivities()
    await renderAbout()

    const counts = await repo.countLocalData()
    await waitFor(() =>
      expect(screen.getByText(`${counts.routines} routine · ${counts.activities} activities`))
        .toBeInTheDocument())
  })

  it('lists the shortcuts, which nothing else in the app advertises', async () => {
    await renderAbout()
    expect(screen.getByText('Alt-drag a block')).toBeInTheDocument()
    expect(screen.getByText('Undo / redo')).toBeInTheDocument()
  })

  it('closes on the button and on the backdrop', async () => {
    const onClose = vi.fn()
    const { rerender } = await renderAbout(onClose)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(<AboutDialog onClose={onClose} />)
    await settled()
    await userEvent.click(document.querySelector('.modal-overlay')!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('keeps a click inside the panel from closing it', async () => {
    const onClose = vi.fn()
    await renderAbout(onClose)
    await userEvent.click(screen.getByRole('heading', { name: 'Weekbeat' }))
    expect(onClose).not.toHaveBeenCalled()
  })
})
