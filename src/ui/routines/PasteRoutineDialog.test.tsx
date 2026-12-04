import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Template } from '@/domain/types'
import { PasteRoutineDialog } from './PasteRoutineDialog'

let templates: Template[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  templates = await db.templates.toArray()
})

async function paste(text: string) {
  const user = userEvent.setup()
  await user.click(screen.getByLabelText("Claude's reply"))
  await user.paste(text)
  return user
}

describe('PasteRoutineDialog', () => {
  it('keeps Create disabled until a block parses', async () => {
    render(<PasteRoutineDialog templates={templates} onClose={vi.fn()} onCreated={vi.fn()} />)
    const create = screen.getByRole('button', { name: 'Create routine' })
    expect(create).toBeDisabled()
    await paste('Sounds good!')
    expect(create).toBeDisabled()
  })

  it('summarises what will be created', async () => {
    render(<PasteRoutineDialog templates={templates} onClose={vi.fn()} onCreated={vi.fn()} />)
    await paste('Routine: Test week\nMon\n07:00-08:00 Workout\n07:30-08:00 Sauna\nTue\n7am Run')
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Test week')
    expect(status).toHaveTextContent('2 sessions')
    expect(status).toHaveTextContent('1 new activity')
    expect(status).toHaveTextContent(/1 overlapping/)
    expect(status).toHaveTextContent('7am Run')
  })

  it('creates the routine and reports it', async () => {
    const onCreated = vi.fn()
    render(<PasteRoutineDialog templates={templates} onClose={vi.fn()} onCreated={onCreated} />)
    const user = await paste('Routine: Test week\nMon\n07:00-08:00 Workout\nTue\n09:00-10:00 Sauna')
    await user.click(screen.getByRole('button', { name: 'Create routine' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
    const routine = (await db.routines.toArray()).find((r) => r.name === 'Test week')!
    expect(routine.isActive).toBe(true)
    const placed = (await db.instances.toArray()).filter((i) => i.routineId === routine.id && i.deletedAt === null)
    expect(placed).toHaveLength(2)
  })
})
