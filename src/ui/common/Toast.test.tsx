import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { Toast } from './Toast'

beforeEach(() => {
  useUi.setState({ toast: null })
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
