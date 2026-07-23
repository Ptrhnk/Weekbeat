import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import type { Instance, Template } from '@/domain/types'
import { TemplatePalette } from './TemplatePalette'

let templates: Template[]
let instances: Instance[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  templates = (await db.templates.toArray()).filter((t) => !t.archived)
  instances = await db.instances.toArray()
})

describe('TemplatePalette', () => {
  it('lists the most-used template first', () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const cards = screen.getAllByTestId(/^template-card-/)
    // The morning stack is placed seven times each; Work five.
    expect(cards[0]).toHaveTextContent(/Breakfast|Kardio|Wake up/)
  })

  it('shows each template duration in hours and minutes', () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getByText('4h')).toBeInTheDocument()      // Work, 240
    expect(screen.getByText('1h30')).toBeInTheDocument()    // Hrazda, 90
    expect(screen.getAllByText('30m').length).toBeGreaterThan(0)
  })

  it('calls onEdit with the template id when a card is activated', async () => {
    const onEdit = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={onEdit} onNew={vi.fn()} />)
    const piano = templates.find((t) => t.name === 'Piano')!
    await userEvent.click(screen.getByTestId(`template-card-${piano.id}`))
    expect(onEdit).toHaveBeenCalledWith(piano.id)
  })

  it('calls onNew from the new-template button', async () => {
    const onNew = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={onNew} />)
    await userEvent.click(screen.getByRole('button', { name: /new template/i }))
    expect(onNew).toHaveBeenCalled()
  })

  it('reveals archived templates behind a toggle and unarchives them', async () => {
    const beach = templates.find((t) => t.name === 'Beach')!
    await repo.updateTemplate(beach.id, { archived: true })
    const visible = templates.filter((t) => t.id !== beach.id)

    render(<TemplatePalette templates={visible} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(screen.queryByText('Beach')).not.toBeInTheDocument()

    // `findByRole`, not `getByRole`: the archived list comes from a live query that
    // returns undefined on the first synchronous render, so the toggle does not
    // exist yet at the instant `render` returns.
    await userEvent.click(await screen.findByRole('button', { name: /archived/i }))
    await userEvent.click(await screen.findByRole('button', { name: /unarchive beach/i }))

    await waitFor(async () => expect((await db.templates.get(beach.id))?.archived).toBe(false))
  })
})
