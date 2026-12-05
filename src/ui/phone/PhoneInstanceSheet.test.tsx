import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Template } from '@/domain/types'
import { PhoneInstanceSheet } from './PhoneInstanceSheet'

/** Ne 18:00–20:00 in the seed, comfortably inside the day's bounds. */
async function brusle() {
  const template = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
  const instance = (await db.instances.toArray()).find((i) => i.templateId === template.id)!
  return { template, instance }
}

function renderSheet(instance: Instance, template: Template, onClose = () => {}) {
  return render(
    <PhoneInstanceSheet
      instance={instance}
      template={template}
      onClose={onClose}
    />,
  )
}

async function reload(id: string) {
  return (await db.instances.get(id))!
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('PhoneInstanceSheet', () => {
  it('shows the template name and the current placement', async () => {
    const { instance, template } = await brusle()
    renderSheet(instance, template)
    expect(screen.getByText('Brusle')).toBeInTheDocument()
    expect(screen.getByText(/Ne 18:00–20:00/)).toBeInTheDocument()
  })

  it('offers nothing that moves or resizes the block', async () => {
    const { instance, template } = await brusle()
    renderSheet({ ...instance, customDuration: true }, template)
    for (const name of [/previous day/i, /next day/i, /30 minutes/i, /reset duration/i]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    // Repeat every day copies the block; it does not move it.
    expect(screen.getByRole('button', { name: 'Repeat every day' })).toBeInTheDocument()
  })

  it('puts the note first, before the playbook, as the desktop panel does', async () => {
    const { instance, template } = await brusle()
    renderSheet({ ...instance, note: 'Bring shoes' }, { ...template, playbook: 'Warm up first' })
    const note = screen.getByText('Bring shoes')
    const playbook = screen.getByText('Warm up first')
    expect(note.compareDocumentPosition(playbook) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('opens the note for editing from the prompt and saves it', async () => {
    const { instance, template } = await brusle()
    renderSheet({ ...instance, note: undefined }, template)
    await userEvent.click(screen.getByRole('button', { name: 'Write a note for this session' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'Bring shoes')
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }))
    await waitFor(async () => expect((await reload(instance.id)).note).toBe('Bring shoes'))
  })

  it('removes the instance and closes', async () => {
    const { instance, template } = await brusle()
    const onClose = vi.fn()
    renderSheet(instance, template, onClose)
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(async () => expect((await reload(instance.id)).deletedAt).not.toBeNull())
    expect(onClose).toHaveBeenCalled()
  })
})
