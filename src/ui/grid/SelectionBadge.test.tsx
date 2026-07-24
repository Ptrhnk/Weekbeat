import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SelectionBadge } from './SelectionBadge'

describe('SelectionBadge', () => {
  it('renders nothing when the selection is empty', () => {
    const { container } = render(
      <SelectionBadge count={0} onClear={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the count and routes its buttons', () => {
    const onClear = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    render(<SelectionBadge count={3} onClear={onClear} onEdit={onEdit} onDelete={onDelete} />)

    expect(screen.getByText('3 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'edit selected' }))
    fireEvent.click(screen.getByRole('button', { name: 'remove selected' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onEdit).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
    expect(onClear).toHaveBeenCalledOnce()
  })
})
