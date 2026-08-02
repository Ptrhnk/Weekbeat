import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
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
    expect(cancel.closest('.sheet__list')).toBeNull()
    expect(cancel.closest('.sheet__head')).not.toBeNull()
  })

  it('reports a rejected placement', async () => {
    renderPhone()
    // Beach is 2h and Monday's day ends at 24:00, so 23:00 cannot hold it.
    await userEvent.click(screen.getByTestId('slot-0-1380'))
    const sheet = await screen.findByRole('dialog')
    await userEvent.click(within(sheet).getByRole('button', { name: /Beach/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/bounds/i)
  })
})
