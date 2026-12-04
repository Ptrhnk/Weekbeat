import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { seedIfEmpty } from '@/data/seed'
import type { Instance } from '@/domain/types'
import { NoteField, NoteText } from './NoteField'

let instance: Instance

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  instance = (await db.instances.toArray())[0]!
})

const stored = async () => (await db.instances.get(instance.id))!

describe('NoteText', () => {
  it('links URLs and leaves trailing punctuation outside', () => {
    const { container } = render(<NoteText text={'see https://ex.com/x.'} />)
    const link = screen.getByRole('link', { name: 'https://ex.com/x' })
    expect(link).toHaveAttribute('href', 'https://ex.com/x')
    expect(link).toHaveAttribute('target', '_blank')
    expect(container.textContent).toBe('see https://ex.com/x.')
  })
})

describe('NoteText selection', () => {
  it('opts out of panel dragging', () => {
    const { container } = render(<NoteText text="x" />)
    expect(container.querySelector('[data-no-drag]')).not.toBeNull()
  })
})

describe('NoteField', () => {
  it('adds a note', async () => {
    render(<NoteField instance={instance} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await userEvent.type(screen.getByLabelText('Note'), 'scales')
    await userEvent.tab()
    await waitFor(async () => expect((await stored()).note).toBe('scales'))
  })

  it('stays in edit mode after blur, so the panel keeps its size', async () => {
    render(<NoteField instance={instance} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await userEvent.type(screen.getByLabelText('Note'), 'x')
    await userEvent.tab()
    await waitFor(async () => expect((await stored()).note).toBe('x'))
    expect(screen.getByLabelText('Note')).toBeInTheDocument()
  })

  it('saves when closed mid-typing', async () => {
    const { unmount } = render(<NoteField instance={instance} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await userEvent.type(screen.getByLabelText('Note'), 'legs')
    unmount()
    await waitFor(async () => expect((await stored()).note).toBe('legs'))
  })

  it('Enter adds a newline', async () => {
    render(<NoteField instance={instance} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await userEvent.type(screen.getByLabelText('Note'), 'a{Enter}b')
    await userEvent.tab()
    await waitFor(async () => expect((await stored()).note).toBe('a\nb'))
  })

  it('clearing removes the note', async () => {
    await repo.setInstanceNote(instance.id, 'x')
    render(<NoteField instance={await stored()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.clear(screen.getByLabelText('Note'))
    await userEvent.tab()
    await waitFor(async () => expect('note' in (await stored())).toBe(false))
  })
})
