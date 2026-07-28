import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'

function view(onClose = vi.fn(), items: ContextMenuItem[] = [{ label: 'Archive', onSelect: vi.fn() }]) {
  render(<ContextMenu at={{ x: 20, y: 30 }} label="Actions for Piano" items={items} onClose={onClose} />)
  return onClose
}

describe('ContextMenu', () => {
  it('runs the chosen item and closes', async () => {
    const onSelect = vi.fn()
    const onClose = view(vi.fn(), [{ label: 'Archive', onSelect }])
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))
    expect(onSelect).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('closes on Escape and on a press outside, but not inside', async () => {
    const onClose = view()
    // The outside listener is attached a tick late, so the opening press cannot
    // close it; wait for that.
    await new Promise((resolve) => setTimeout(resolve, 0))

    fireEvent.pointerDown(screen.getByRole('menu'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.pointerDown(document.body)
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('closes when the page moves out from under it', () => {
    const onClose = view()
    fireEvent.scroll(window)
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps itself inside the viewport', () => {
    const onClose = vi.fn()
    // jsdom reports a zero-size rect, so the clamp lands on the far edge; what
    // this proves is that an off-screen x is pulled back at all.
    render(
      <ContextMenu
        at={{ x: 10_000, y: 10_000 }}
        label="Actions"
        items={[{ label: 'Archive', onSelect: vi.fn() }]}
        onClose={onClose}
      />,
    )
    const menu = screen.getByRole('menu')
    expect(parseInt(menu.style.left, 10)).toBeLessThanOrEqual(window.innerWidth)
    expect(parseInt(menu.style.top, 10)).toBeLessThanOrEqual(window.innerHeight)
  })

  it('marks a destructive item so it does not read as one of the others', () => {
    view(vi.fn(), [
      { label: 'Archive', onSelect: vi.fn() },
      { label: 'Delete', onSelect: vi.fn(), danger: true },
    ])
    expect(screen.getByRole('menuitem', { name: 'Delete' }))
      .toHaveClass('context-menu__item--danger')
    expect(screen.getByRole('menuitem', { name: 'Archive' }))
      .not.toHaveClass('context-menu__item--danger')
  })
})
