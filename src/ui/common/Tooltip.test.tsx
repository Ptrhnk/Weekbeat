import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipLayer } from './Tooltip'

describe('TooltipLayer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function setup() {
    render(
      <>
        <button type="button" aria-label="Edit note" data-tip="Edit note">✎</button>
        <button type="button">Plain</button>
        <TooltipLayer />
      </>,
    )
    return screen.getByRole('button', { name: 'Edit note' })
  }

  it('shows the data-tip text after a short hover, and hides it when the pointer leaves', () => {
    const button = setup()
    fireEvent.pointerOver(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(400) })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Edit note')
    fireEvent.pointerOut(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('hides on press, so it never covers what the click opens', () => {
    const button = setup()
    fireEvent.pointerOver(button)
    act(() => { vi.advanceTimersByTime(400) })
    fireEvent.pointerDown(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('shows at once on keyboard focus', () => {
    const button = setup()
    fireEvent.focusIn(button)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Edit note')
    fireEvent.focusOut(button)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('ignores elements without data-tip', () => {
    setup()
    fireEvent.pointerOver(screen.getByRole('button', { name: 'Plain' }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
