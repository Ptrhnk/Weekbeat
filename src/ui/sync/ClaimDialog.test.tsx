import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ClaimDialog } from './ClaimDialog'

describe('ClaimDialog', () => {
  it('says what it found, in the plural or not', () => {
    const { rerender } = render(
      <ClaimDialog claim={{ routines: 3, activities: 22 }} onResolve={vi.fn()} />,
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('3 routines and 22 activities')

    rerender(<ClaimDialog claim={{ routines: 1, activities: 1 }} onResolve={vi.fn()} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('1 routine and 1 activity')
  })

  it('leaves out a side that has nothing in it', () => {
    render(<ClaimDialog claim={{ routines: 0, activities: 4 }} onResolve={vi.fn()} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('4 activities')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('routine')
  })

  it('reports which way the user answered', async () => {
    const onResolve = vi.fn()
    const { rerender } = render(
      <ClaimDialog claim={{ routines: 1, activities: 0 }} onResolve={onResolve} />,
    )
    await userEvent.click(screen.getByRole('button', { name: /add to my account/i }))
    expect(onResolve).toHaveBeenCalledWith(true)

    rerender(<ClaimDialog claim={{ routines: 1, activities: 0 }} onResolve={onResolve} />)
    await userEvent.click(screen.getByRole('button', { name: /don't add it/i }))
    expect(onResolve).toHaveBeenCalledWith(false)
  })

  it('cannot be dismissed without answering', async () => {
    // Syncing is held until this resolves, and both answers are a decision —
    // so there is deliberately no close button and no backdrop dismissal.
    const onResolve = vi.fn()
    const { container } = render(
      <ClaimDialog claim={{ routines: 2, activities: 0 }} onResolve={onResolve} />,
    )
    expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument()

    await userEvent.click(container.querySelector('.modal-overlay')!)
    await userEvent.keyboard('{Escape}')
    expect(onResolve).not.toHaveBeenCalled()
  })
})
