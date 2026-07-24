import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import { BatchInstancePanel } from './BatchInstancePanel'

let ids: string[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  ids = (await db.instances.toArray()).filter((i) => i.weekday === 0).slice(0, 2).map((i) => i.id)
})

describe('BatchInstancePanel', () => {
  it('shows the count of instances', () => {
    render(<BatchInstancePanel instanceIds={ids} onClose={vi.fn()} onClear={vi.fn()} />)
    expect(screen.getByText(`${ids.length} instances`)).toBeInTheDocument()
  })

  it('sets one duration for all of them', async () => {
    render(<BatchInstancePanel instanceIds={ids} onClose={vi.fn()} onClear={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '2h' })) // 120 min
    await waitFor(async () => {
      for (const id of ids) expect((await db.instances.get(id))?.durationMin).toBe(120)
    })
  })

  it('removes all and clears', async () => {
    const onClear = vi.fn()
    render(<BatchInstancePanel instanceIds={ids} onClose={vi.fn()} onClear={onClear} />)
    await userEvent.click(screen.getByRole('button', { name: /remove all/i }))
    await waitFor(async () => {
      for (const id of ids) expect((await db.instances.get(id))?.deletedAt).not.toBeNull()
      expect(onClear).toHaveBeenCalled()
    })
  })
})
