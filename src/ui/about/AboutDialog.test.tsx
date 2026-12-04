import { act, render, screen, waitFor } from '@testing-library/react'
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

  it('keeps the shortcuts on their own tab, out of the way', async () => {
    await renderAbout()
    expect(screen.queryByText('Alt-drag a session')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Shortcuts' }))
    expect(screen.getByText('Alt-drag a session')).toBeInTheDocument()
    expect(screen.getByText('Undo / redo')).toBeInTheDocument()
    // The build stamp belongs to the other tab and steps aside for them.
    expect(screen.queryByText('Build')).not.toBeInTheDocument()
  })

  it('opens straight onto the shortcuts when asked', async () => {
    render(<AboutDialog onClose={vi.fn()} tab="shortcuts" />)
    expect(screen.getByText('Alt-drag a session')).toBeInTheDocument()
  })

  it('says how to install when the browser offers no prompt', async () => {
    await renderAbout()
    expect(screen.queryByRole('button', { name: 'Install Weekbeat' })).not.toBeInTheDocument()
    // Chrome withholds the prompt from an app it already installed; the panel
    // must not read as though installing were impossible.
    expect(screen.getByText(/Install from your browser/)).toBeInTheDocument()
  })

  it('offers the install once the browser says it can', async () => {
    await renderAbout()
    expect(screen.queryByRole('button', { name: 'Install Weekbeat' })).not.toBeInTheDocument()

    const prompt = vi.fn(async () => {})
    const event = Object.assign(new Event('beforeinstallprompt'), {
      prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    })
    await act(async () => { window.dispatchEvent(event) })

    await userEvent.click(screen.getByRole('button', { name: 'Install Weekbeat' }))
    expect(prompt).toHaveBeenCalled()
    // Single-use: the accepted prompt cannot be offered again.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Install Weekbeat' })).not.toBeInTheDocument())
    expect(screen.getByText('Installed on this device.')).toBeInTheDocument()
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
