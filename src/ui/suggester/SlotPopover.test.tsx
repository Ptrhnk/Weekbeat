import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import type { Min, Routine, Weekday } from '@/domain/types'
import { SlotPopover, popoverPosition } from './SlotPopover'

const VIEWPORT = { width: 1000, height: 800 }
const SIZE = { width: 260, height: 340 }

describe('popoverPosition', () => {
  it('sits to the right of the slot, level with its top', () => {
    const anchor = { left: 200, top: 300, right: 300, bottom: 330 }
    expect(popoverPosition(anchor, VIEWPORT, SIZE)).toEqual({ left: 308, top: 300 })
  })

  it('flips to the left of the slot when the right would overflow', () => {
    const anchor = { left: 800, top: 100, right: 900, bottom: 130 }
    expect(popoverPosition(anchor, VIEWPORT, SIZE).left).toBe(800 - 8 - SIZE.width)
  })

  it('lifts the card so its bottom stays on screen', () => {
    const anchor = { left: 200, top: 700, right: 300, bottom: 730 }
    expect(popoverPosition(anchor, VIEWPORT, SIZE).top).toBe(800 - 8 - SIZE.height)
  })

  it('never leaves the top-left corner of the viewport', () => {
    const anchor = { left: 4, top: 4, right: 8, bottom: 20 }
    const narrow = { width: 200, height: 200 }
    const position = popoverPosition(anchor, narrow, SIZE)
    expect(position.left).toBeGreaterThanOrEqual(8)
    expect(position.top).toBeGreaterThanOrEqual(8)
  })
})

describe('SlotPopover', () => {
  let routine: Routine

  beforeEach(async () => {
    await db.delete()
    await db.open()
    routine = await repo.createRoutine({ name: 'Week', timezone: 'Europe/Prague' })
    await repo.createTemplate({ name: 'Reading', icon: 'book', color: '#2563EB', defaultDurationMin: 30 })
  })

  async function renderPopover() {
    const onClose = vi.fn()
    const onCreate = vi.fn()
    const templates = await db.templates.toArray()
    const view = render(
      <div>
        <button type="button">outside</button>
        <SlotPopover
          routine={routine}
          weekday={0 as Weekday}
          startMin={1020 as Min}
          templates={templates}
          instances={[]}
          onClose={onClose}
          onCreate={onCreate}
        />
      </div>,
    )
    return { ...view, onClose, onCreate }
  }

  it('names the slot it is aimed at', async () => {
    await renderPopover()
    expect(screen.getByRole('dialog', { name: /add at 17:00/i })).toBeInTheDocument()
    expect(screen.getByText('Po 17:00')).toBeInTheDocument()
  })

  it('closes when the click lands outside it', async () => {
    const { onClose } = await renderPopover()
    await userEvent.click(screen.getByRole('button', { name: 'outside' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('stays open while it is being used', async () => {
    const { onClose } = await renderPopover()
    await userEvent.click(screen.getByRole('textbox', { name: /search/i }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('sketches the highlighted activity on the grid, at the length it would take', async () => {
    await repo.createTemplate({ name: 'Zumba', icon: 'yoga', color: '#000', defaultDurationMin: 120 })
    await renderPopover()

    // Nothing is placed yet, so the two are offered alphabetically.
    await waitFor(() => expect(useUi.getState().pendingPlacement)
      .toEqual({ weekday: 0, startMin: 1020, durationMin: 30 })) // Reading, 30m
    await userEvent.keyboard('{ArrowDown}')
    await waitFor(() => expect(useUi.getState().pendingPlacement?.durationMin).toBe(120))
  })

  it('takes the sketch away with it', async () => {
    const { unmount } = await renderPopover()
    await waitFor(() => expect(useUi.getState().pendingPlacement).not.toBeNull())
    unmount()
    expect(useUi.getState().pendingPlacement).toBeNull()
  })
})
