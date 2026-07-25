import { describe, expect, it } from 'vitest'
import type { Min, Routine } from './types'
import { ROUTINE_SORTS, isRoutineSort, routineCreatedAt, routineLastUsedAt, sortRoutines } from './routineSort'

function routine(name: string, patch: Partial<Routine> = {}): Routine {
  return {
    id: name,
    name,
    timezone: 'Europe/Prague',
    dayStart: 480 as Min,
    dayEnd: 1200 as Min,
    dayOverrides: {},
    suggesterMode: 'tap-slot',
    iconStyle: 'mono',
    publicToken: `tok-${name}`,
    isActive: false,
    updatedAt: 0,
    deletedAt: null,
    dirty: false,
    ...patch,
  }
}

const names = (routines: Routine[]) => routines.map((r) => r.name)

describe('routineCreatedAt / routineLastUsedAt', () => {
  it('reads the stamps when present', () => {
    const r = routine('A', { createdAt: 10, lastUsedAt: 20, updatedAt: 99 })
    expect(routineCreatedAt(r)).toBe(10)
    expect(routineLastUsedAt(r)).toBe(20)
  })

  it('falls back to updatedAt for rows written before the stamps existed', () => {
    // Sync can deliver a row from a device that has not migrated yet.
    const r = routine('A', { updatedAt: 99 })
    expect(routineCreatedAt(r)).toBe(99)
    expect(routineLastUsedAt(r)).toBe(99)
  })
})

describe('sortRoutines', () => {
  const winter = routine('Winter', { createdAt: 300, lastUsedAt: 100 })
  const summer = routine('Summer', { createdAt: 100, lastUsedAt: 300 })
  const autumn = routine('Autumn', { createdAt: 200, lastUsedAt: 200 })
  const all = [winter, summer, autumn]

  it('puts the newest first by default', () => {
    expect(names(sortRoutines(all, 'newest'))).toEqual(['Winter', 'Autumn', 'Summer'])
  })

  it('sorts by name', () => {
    expect(names(sortRoutines(all, 'name'))).toEqual(['Autumn', 'Summer', 'Winter'])
  })

  it('puts the most recently opened first', () => {
    expect(names(sortRoutines(all, 'last-used'))).toEqual(['Summer', 'Autumn', 'Winter'])
  })

  it('breaks ties by name, so the order never wobbles between renders', () => {
    const a = routine('Beta', { createdAt: 5 })
    const b = routine('Alpha', { createdAt: 5 })
    expect(names(sortRoutines([a, b], 'newest'))).toEqual(['Alpha', 'Beta'])
    expect(names(sortRoutines([a, b], 'last-used'))).toEqual(['Alpha', 'Beta'])
  })

  it('compares names the way the user reads them, not by code point', () => {
    const sorted = sortRoutines([routine('Zima'), routine('Áčko'), routine('Béta')], 'name')
    expect(names(sorted)).toEqual(['Áčko', 'Béta', 'Zima'])
  })

  it('leaves the input array untouched', () => {
    const input = [winter, summer, autumn]
    sortRoutines(input, 'name')
    expect(names(input)).toEqual(['Winter', 'Summer', 'Autumn'])
  })

  it('sorts routines missing the stamps by their updatedAt', () => {
    const old = routine('Old', { updatedAt: 1 })
    const fresh = routine('Fresh', { updatedAt: 500 })
    expect(names(sortRoutines([old, fresh], 'newest'))).toEqual(['Fresh', 'Old'])
  })
})

describe('isRoutineSort', () => {
  it('accepts every offered mode', () => {
    for (const mode of ROUTINE_SORTS) expect(isRoutineSort(mode)).toBe(true)
  })

  it('rejects anything else, so a stale localStorage value cannot break the list', () => {
    expect(isRoutineSort('oldest')).toBe(false)
    expect(isRoutineSort(null)).toBe(false)
    expect(isRoutineSort('')).toBe(false)
  })
})
