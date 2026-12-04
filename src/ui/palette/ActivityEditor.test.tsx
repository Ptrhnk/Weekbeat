import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { seedIfEmpty } from '@/data/seed'
import type { Template } from '@/domain/types'
import { ActivityEditor } from './ActivityEditor'
import { SWATCHES } from './TemplateEditor'

let template: Template

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  template = (await db.templates.toArray()).find((t) => !t.archived)!
})

describe('ActivityEditor', () => {
  it("is a modal with the settings beside a preview of the activity's blocks", async () => {
    await repo.updateTemplate(template.id, { playbook: '## Level 1' })
    const stored = (await db.templates.get(template.id))!
    render(<ActivityEditor template={stored} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: `Edit ${stored.name}` })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByRole('region', { name: 'Activity settings' })).toBeInTheDocument()
    const preview = within(dialog).getByRole('region', { name: 'Preview' })
    expect(within(preview).getByText(stored.name)).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { name: 'Level 1' })).toBeInTheDocument()
  })

  it('the preview follows the draft before anything is saved', async () => {
    render(<ActivityEditor template={template} onClose={vi.fn()} />)
    const other = SWATCHES.find((c) => c.toLowerCase() !== template.color.toLowerCase())!
    await userEvent.click(screen.getByRole('button', { name: 'Icon and colour' }))
    await userEvent.click(screen.getByRole('button', { name: `colour ${other}` }))
    expect(screen.getByRole('dialog', { name: `Edit ${template.name}` }).style.getPropertyValue('--c')).toBe(other)
    expect((await db.templates.get(template.id))!.color).toBe(template.color)
  })

  it('Save writes and closes; Discard closes without writing', async () => {
    const onClose = vi.fn()
    const { unmount } = render(<ActivityEditor template={template} onClose={onClose} />)
    const other = SWATCHES.find((c) => c.toLowerCase() !== template.color.toLowerCase())!
    await userEvent.click(screen.getByRole('button', { name: 'Icon and colour' }))
    await userEvent.click(screen.getByRole('button', { name: `colour ${other}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))!.color).toBe(other))
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()

    const onClose2 = vi.fn()
    render(<ActivityEditor template={(await db.templates.get(template.id))!} onClose={onClose2} />)
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(onClose2).toHaveBeenCalledTimes(1)
  })
})
