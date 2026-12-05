import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ModalBackdrop } from './ModalBackdrop'

describe('ModalBackdrop', () => {
  it('stays mounted, and only shows when on', () => {
    const { rerender } = render(<ModalBackdrop on={false} />)
    const backdrop = document.querySelector('.modal-backdrop')
    expect(backdrop).toBeInTheDocument()
    expect(backdrop).not.toHaveClass('modal-backdrop--on')
    expect(backdrop).toHaveAttribute('aria-hidden', 'true')

    rerender(<ModalBackdrop on />)
    // The same element, so its opacity and blur can transition.
    expect(document.querySelector('.modal-backdrop')).toBe(backdrop)
    expect(backdrop).toHaveClass('modal-backdrop--on')
  })
})
