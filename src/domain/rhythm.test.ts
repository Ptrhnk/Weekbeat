import { describe, expect, it } from 'vitest'
import { RHYTHM_DAYS, standoutInstances } from './rhythm'
import type { Instance, Min, Weekday } from './types'

let n = 0
function at(templateId: string, weekday: number, startMin: number, patch: Partial<Instance> = {}): Instance {
  return {
    id: `i${n++}`,
    routineId: 'r',
    templateId,
    weekday: weekday as Weekday,
    startMin: startMin as Min,
    durationMin: 30,
    customDuration: false,
    updatedAt: 0,
    deletedAt: null,
    dirty: false,
    ...patch,
  }
}

describe('standoutInstances', () => {
  it('leaves the week\'s rhythm alone and picks out the rest', () => {
    const daily = [0, 1, 2, 3, 4].map((d) => at('breakfast', d, 570))
    const once = at('cinema', 5, 1200)

    const standout = standoutInstances([...daily, once])
    expect(standout.has(once.id)).toBe(true)
    for (const instance of daily) expect(standout.has(instance.id)).toBe(false)
  })

  it('counts a group by weekday, not by placement', () => {
    // Twice on the same day is one day; it is still not a rhythm.
    const twice = [at('work', 0, 600), at('work', 0, 600)]
    const standout = standoutInstances(twice)
    expect(standout.size).toBe(2)
  })

  it('splits a group by start time, so an off-hour session stands out', () => {
    const mornings = [0, 1, 2, 3, 4].map((d) => at('workout', d, 540))
    const saturdayEvening = at('workout', 5, 1140)

    const standout = standoutInstances([...mornings, saturdayEvening])
    expect(standout.has(saturdayEvening.id)).toBe(true)
    expect(standout.has(mornings[0]!.id)).toBe(false)
  })

  it('turns on exactly at the threshold', () => {
    const below = Array.from({ length: RHYTHM_DAYS - 1 }, (_, d) => at('a', d, 600))
    expect(standoutInstances(below).size).toBe(RHYTHM_DAYS - 1)

    const atThreshold = Array.from({ length: RHYTHM_DAYS }, (_, d) => at('b', d, 600))
    expect(standoutInstances(atThreshold).size).toBe(0)
  })

  it('ignores deleted rows on both sides of the count', () => {
    const live = [0, 1, 2].map((d) => at('a', d, 600))
    const tombstones = [3, 4].map((d) => at('a', d, 600, { deletedAt: 1 }))

    const standout = standoutInstances([...live, ...tombstones])
    // The tombstones do not pad the group up to a rhythm…
    expect(standout.size).toBe(3)
    // …and are not themselves offered as standouts.
    for (const dead of tombstones) expect(standout.has(dead.id)).toBe(false)
  })
})
