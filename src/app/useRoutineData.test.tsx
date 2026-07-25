import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { useRoutineData } from './useRoutineData'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('useRoutineData', () => {
  it('returns the active routine with its live templates and instances', async () => {
    const { result } = renderHook(() => useRoutineData())
    await waitFor(() => expect(result.current.routine).toBeDefined())
    expect(result.current.routine?.name).toBe('Summer 2026')
    expect(result.current.templates).toHaveLength(22)
    expect(result.current.instances.length).toBeGreaterThan(20)
  })

  it('keeps archived templates (the grid renders their instances) but drops soft-deleted instances', async () => {
    const { result } = renderHook(() => useRoutineData())
    await waitFor(() => expect(result.current.templates).toHaveLength(22))

    // Archiving hides a template from the palette, not from the grid: its placed
    // instances still render, so it stays in this list.
    const beach = result.current.templates.find((t) => t.name === 'Beach')!
    await repo.updateTemplate(beach.id, { archived: true })
    await waitFor(() => {
      const stillThere = result.current.templates.find((t) => t.id === beach.id)
      expect(stillThere?.archived).toBe(true)
    })
    expect(result.current.templates).toHaveLength(22)

    const first = result.current.instances[0]!
    const before = result.current.instances.length
    await repo.deleteInstance(first.id)
    await waitFor(() => expect(result.current.instances).toHaveLength(before - 1))
  })
})
