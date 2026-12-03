import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Routine, Template } from '@/domain/types'
import { PhoneWeek } from './PhoneWeek'

let routine: Routine
let templates: Template[]
let instances: Instance[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
  templates = await db.templates.toArray()
  instances = await db.instances.toArray()
})

function renderPhone() {
  return render(
    <PhoneWeek routine={routine} templates={templates} instances={instances} initialWeekday={0} />,
  )
}

describe('PhoneWeek', () => {
  it('shows one day at a time, starting on the given weekday', () => {
    renderPhone()
    expect(screen.getByRole('heading', { name: 'Po' })).toBeInTheDocument()
    expect(screen.queryByTestId('day-column-1')).not.toBeInTheDocument()
  })

  it('steps to the next and previous day', async () => {
    renderPhone()
    await userEvent.click(screen.getByRole('button', { name: /next day/i }))
    expect(screen.getByRole('heading', { name: 'Út' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /previous day/i }))
    expect(screen.getByRole('heading', { name: 'Po' })).toBeInTheDocument()
  })

  it('wraps from Sunday to Monday', async () => {
    render(<PhoneWeek routine={routine} templates={templates} instances={instances} initialWeekday={6} />)
    await userEvent.click(screen.getByRole('button', { name: /next day/i }))
    expect(screen.getByRole('heading', { name: 'Po' })).toBeInTheDocument()
  })

  it('opens the slot sheet on an empty slot and places the chosen template', async () => {
    renderPhone()
    // Monday 11:00 is empty in the seed.
    await userEvent.click(screen.getByTestId('slot-0-660'))
    const sheet = await screen.findByRole('dialog', { name: /add at 11:00/i })
    const piano = templates.find((t) => t.name === 'Piano')!
    await userEvent.click(within(sheet).getByRole('button', { name: /Piano/ }))

    await waitFor(async () => {
      const added = (await db.instances.toArray())
        .find((i) => i.templateId === piano.id && i.weekday === 0 && i.startMin === 660)
      expect(added).toBeDefined()
    })
  })

  it('filters the sheet by search text', async () => {
    renderPhone()
    await userEvent.click(screen.getByTestId('slot-0-660'))
    const sheet = await screen.findByRole('dialog')
    await userEvent.type(within(sheet).getByLabelText('Search'), 'bru')
    expect(within(sheet).getByRole('button', { name: /Brusle/ })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /Piano/ })).not.toBeInTheDocument()
  })

  it('leaves the blocks undraggable — no drag, no resize handles', () => {
    renderPhone()
    const block = document.querySelector('.phone [data-instance-id]')!
    expect(block.getAttribute('aria-roledescription')).toBeNull()
    expect(document.querySelector('.phone .instance-block__resize')).toBeNull()
  })

  it('keeps Cancel out of the scrolling list, so a long list never buries it', async () => {
    renderPhone()
    await userEvent.click(screen.getByTestId('slot-0-660'))
    const cancel = await screen.findByRole('button', { name: 'Cancel' })
    expect(cancel.closest('.suggester__list')).toBeNull()
    expect(cancel.closest('.suggester__head')).not.toBeNull()
  })

  describe('the now line', () => {
    // 14:30 on a Tuesday in the routine's own zone, inside a 09:00–00:30 day.
    const TUESDAY_AFTERNOON = new Date('2026-07-28T14:30:00+02:00')

    beforeEach(() => {
      vi.useFakeTimers()
      deviceZone('Europe/Prague')
    })
    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
    })

    function renderAt(weekday: 0 | 1, at: Date, timezone = 'Europe/Prague') {
      vi.setSystemTime(at)
      return render(
        <PhoneWeek
          routine={{ ...routine, timezone }}
          templates={templates}
          instances={instances}
          initialWeekday={weekday}
        />,
      )
    }

    it('marks today with the solid line and its clock', () => {
      renderAt(1, TUESDAY_AFTERNOON)
      expect(screen.getByTestId('now-line-today')).toBeInTheDocument()
      expect(screen.getByTestId('now-chip')).toHaveTextContent('14:30')
    })

    it('draws it faint, without the clock, on any other day', () => {
      const { container } = renderAt(0, TUESDAY_AFTERNOON)
      expect(container.querySelector('.now-line')).toBeInTheDocument()
      expect(container.querySelector('.now-line--today')).toBeNull()
      expect(screen.queryByTestId('now-chip')).not.toBeInTheDocument()
    })

    it("follows the device's zone, not the one the routine was saved in", () => {
      renderAt(1, TUESDAY_AFTERNOON, 'Europe/Lisbon')
      expect(screen.getByTestId('now-chip')).toHaveTextContent('14:30')
    })

    it('stays away when now falls outside the day', () => {
      const { container } = renderAt(1, new Date('2026-07-28T04:00:00+02:00'))
      expect(container.querySelector('.now-line')).toBeNull()
    })
  })

  it('trims a placement that would run past the end of the day', async () => {
    renderPhone()
    // Beach is 2h and Monday's day ends at 00:30, so 23:00 holds only 90m of
    // it — a shorter block is a better answer than a refusal.
    await userEvent.click(screen.getByTestId('slot-0-1380'))
    const sheet = await screen.findByRole('dialog')
    await userEvent.click(within(sheet).getByRole('button', { name: /Beach/ }))

    await waitFor(async () => {
      const added = (await db.instances.toArray()).find((i) => i.weekday === 0 && i.startMin === 1380)
      expect(added?.durationMin).toBe(90)
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

/** Pretend the device sits in `timeZone`, whatever the machine running the tests says. */
function deviceZone(timeZone: string) {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...real.call(this), timeZone }
  })
}
