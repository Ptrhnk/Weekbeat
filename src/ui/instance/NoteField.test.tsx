import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

// A panel closed mid-edit saves its note on unmount. Unmount here and let that
// write land, or it hits the database the next test is busy resetting.
afterEach(async () => {
  cleanup()
  await new Promise((r) => setTimeout(r, 20))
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

describe('NoteText formatting', () => {
  it('shows a markdown link as its label', () => {
    const { container } = render(<NoteText text={'See [Playbook](https://claude.ai/artifact/35G) now'} />)
    const link = screen.getByRole('link', { name: 'Playbook' })
    expect(link).toHaveAttribute('href', 'https://claude.ai/artifact/35G')
    expect(container.textContent).toBe('See Playbook now')
  })

  it('leaves a bracketed label without a web link as text', () => {
    const { container } = render(<NoteText text={'[draft](notes.txt)'} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container.textContent).toBe('[draft](notes.txt)')
  })

  it('puts each line on its own row', () => {
    const { container } = render(<NoteText text={'a\nb\n\nc'} />)
    expect(container.querySelectorAll('.note__line')).toHaveLength(4)
  })
})

describe('NoteText selection', () => {
  it('opts out of panel dragging', () => {
    const { container } = render(<NoteText text="x" />)
    expect(container.querySelector('[data-no-drag]')).not.toBeNull()
  })
})

describe('NoteField', () => {
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save note' }))

  it('adds a note on Save and goes back to reading it', async () => {
    render(<NoteField instance={instance} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await userEvent.type(screen.getByLabelText('Note'), 'scales')
    await save()
    await waitFor(async () => expect((await stored()).note).toBe('scales'))
    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument()
  })

  it('Discard keeps the old note and saves nothing', async () => {
    await repo.setInstanceNote(instance.id, 'old')
    const { unmount } = render(<NoteField instance={await stored()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.type(screen.getByLabelText('Note'), ' new')
    await userEvent.click(screen.getByRole('button', { name: 'Discard note changes' }))
    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument()
    unmount()
    await new Promise((r) => setTimeout(r, 20))
    expect((await stored()).note).toBe('old')
  })

  it('puts the cursor at the end, so typing or pasting appends', async () => {
    await repo.setInstanceNote(instance.id, 'old')
    render(<NoteField instance={await stored()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.keyboard(' new')
    await save()
    await waitFor(async () => expect((await stored()).note).toBe('old new'))
  })

  it('blur alone does not leave edit mode, so the panel keeps its size', async () => {
    render(<NoteField instance={instance} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))
    await userEvent.type(screen.getByLabelText('Note'), 'x')
    await userEvent.tab()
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
    await save()
    await waitFor(async () => expect((await stored()).note).toBe('a\nb'))
  })

  it('clearing removes the note', async () => {
    await repo.setInstanceNote(instance.id, 'x')
    render(<NoteField instance={await stored()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit note' }))
    await userEvent.clear(screen.getByLabelText('Note'))
    await save()
    await waitFor(async () => expect('note' in (await stored())).toBe(false))
  })
})
