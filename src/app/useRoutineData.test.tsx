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
    expect(result.current.routine?.name).toBe('Default')
    expect(result.current.templates).toHaveLength(16)
    expect(result.current.instances.length).toBeGreaterThan(20)
  })

  it('excludes archived templates and soft-deleted instances', async () => {
    const { result } = renderHook(() => useRoutineData())
    await waitFor(() => expect(result.current.templates).toHaveLength(16))

    const beach = result.current.templates.find((t) => t.name === 'Beach')!
    await repo.updateTemplate(beach.id, { archived: true })
    await waitFor(() => expect(result.current.templates).toHaveLength(15))

    const first = result.current.instances[0]!
    const before = result.current.instances.length
    await repo.deleteInstance(first.id)
    await waitFor(() => expect(result.current.instances).toHaveLength(before - 1))
  })
})
