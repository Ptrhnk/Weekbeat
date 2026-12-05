import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import { clearHistory, record, recordStep } from '@/data/history'
import * as repo from '@/data/repo'
import { Toast } from './Toast'

beforeEach(() => {
  useUi.setState({ toast: null, updateReady: null })
})

describe('Toast', () => {
  it('shows nothing until a message is raised', () => {
    render(<Toast />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows the message that was raised', () => {
    render(<Toast />)
    act(() => useUi.getState().showToast('Drag an activity from the list'))
    expect(screen.getByRole('status')).toHaveTextContent('Drag an activity from the list')
  })

  it('dismisses on click', async () => {
    render(<Toast />)
    act(() => useUi.getState().showToast('Anything'))
    await userEvent.click(screen.getByRole('status'))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  describe('with fake timers', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('dismisses itself after a few seconds', () => {
      render(<Toast />)
      act(() => useUi.getState().showToast('Anything'))
      expect(screen.getByRole('status')).toBeInTheDocument()

      act(() => { vi.advanceTimersByTime(3500) })
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('restarts its timer when the same message is raised again', () => {
      render(<Toast />)
      act(() => useUi.getState().showToast('Same'))

      // Most of the way through the first toast's life, raise it again. The
      // first timeout must not be allowed to cut the second one short.
      act(() => { vi.advanceTimersByTime(3000) })
      act(() => useUi.getState().showToast('Same'))
      act(() => { vi.advanceTimersByTime(1000) })

      expect(screen.getByRole('status')).toBeInTheDocument()
    })
  })
})

describe('Toast — undo offers', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    clearHistory()
  })

  it('an Undo toast closes once its step is no longer the latest', async () => {
    const make = (name: string) => repo.createTemplate({ name, icon: 'mic', color: '#000000', defaultDurationMin: 30 })
    const { stepId } = await recordStep('New activity', () => make('Talk'))
    render(<Toast />)
    act(() => useUi.getState().showToast('Created "Talk"', { label: 'Undo', stepId: stepId!, run: () => {} }))
    expect(screen.getByRole('status')).toBeInTheDocument()

    await act(() => record('New activity', () => make('Walk')))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('Toast — new version ready', () => {
  it('offers a refresh and keeps offering it until acted on', async () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    render(<Toast />)
    act(() => useUi.getState().setUpdateReady(reload))
    expect(screen.getByRole('status')).toHaveTextContent('New version available')
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument()
    vi.useRealTimers()
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('steps aside for a passing toast and comes back after it', () => {
    render(<Toast />)
    act(() => useUi.getState().setUpdateReady(vi.fn()))
    act(() => useUi.getState().showToast('Copied'))
    expect(screen.getByRole('status')).toHaveTextContent('Copied')
    act(() => useUi.getState().dismissToast())
    expect(screen.getByRole('status')).toHaveTextContent('New version available')
  })

  it('puts the refresh off when the toast itself is tapped', async () => {
    const reload = vi.fn()
    render(<Toast />)
    act(() => useUi.getState().setUpdateReady(reload))
    await userEvent.click(screen.getByRole('status'))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })
})
