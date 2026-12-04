import type { Instance, Min, Template, Weekday } from './types'

/** Palette order: the user's manual arrangement, lowest sortIndex first. */
export function byOrder(templates: Template[]): Template[] {
  return [...templates].sort((a, b) => a.sortIndex - b.sortIndex)
}

/**
 * Palette order: most-used in the current routine first, alphabetical on ties.
 * Seasonal templates sink on their own as they fall out of use.
 */
export function sortByUsage(templates: Template[], instances: Instance[]): Template[] {
  const counts = new Map<string, number>()
  for (const instance of instances) {
    if (instance.deletedAt !== null) continue
    counts.set(instance.templateId, (counts.get(instance.templateId) ?? 0) + 1)
  }
  return [...templates].sort((a, b) => {
    const diff = (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
    return diff !== 0 ? diff : a.name.localeCompare(b.name)
  })
}

/** Beyond this, when an activity is usually done says nothing about the slot. */
const AFFINITY_WINDOW = 120

/** A placement on the same weekday counts half again as much as one elsewhere. */
const SAME_WEEKDAY_BONUS = 1.5

/**
 * Suggester order for one empty slot: the activities most often placed around
 * this time of day first, narrowed to `query`.
 *
 * Preferred start hours are observed rather than declared — the answer is
 * already in the placements, so no field on `Template` has to be filled in or
 * kept true. Each of an activity's placements contributes a share that falls
 * off linearly with its distance from the slot and dies at `AFFINITY_WINDOW`,
 * weighted up when it sits on the same weekday.
 *
 * Ties fall back to `sortByUsage`'s reasoning: total placements, then name. A
 * routine with nothing in it yet therefore lists exactly what `sortByUsage`
 * would, which is what the phone sheet showed before this existed.
 */
export function rankForSlot(
  templates: Template[],
  instances: Instance[],
  slot: { weekday: Weekday; startMin: Min },
  query = '',
): Template[] {
  const affinity = new Map<string, number>()
  const counts = new Map<string, number>()
  for (const instance of instances) {
    if (instance.deletedAt !== null) continue
    counts.set(instance.templateId, (counts.get(instance.templateId) ?? 0) + 1)
    const distance = Math.abs(instance.startMin - slot.startMin)
    const proximity = Math.max(0, 1 - distance / AFFINITY_WINDOW)
    const weight = proximity * (instance.weekday === slot.weekday ? SAME_WEEKDAY_BONUS : 1)
    affinity.set(instance.templateId, (affinity.get(instance.templateId) ?? 0) + weight)
  }

  const needle = query.trim().toLowerCase()
  const matched = templates.filter((t) => !t.archived && t.name.toLowerCase().includes(needle))

  return matched.sort((a, b) => {
    // What you typed beats what the slot suggests: a name that starts with the
    // query leads one that merely contains it. An empty query matches every
    // name at the front, so this term drops out of the plain case.
    const prefix = Number(b.name.toLowerCase().startsWith(needle))
      - Number(a.name.toLowerCase().startsWith(needle))
    if (prefix !== 0) return prefix
    const score = (affinity.get(b.id) ?? 0) - (affinity.get(a.id) ?? 0)
    if (score !== 0) return score
    const usage = (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
    return usage !== 0 ? usage : a.name.localeCompare(b.name)
  })
}

/**
 * Colors for `count` new activities: unused palette colors first, then the
 * least used, ties in palette order. Each pick counts as used for the next, so
 * one paste of five new activities never hands out the same color twice while
 * an unused one remains.
 */
export function pickColors(palette: readonly string[], taken: readonly string[], count: number): string[] {
  const uses = new Map(palette.map((c) => [c.toLowerCase(), 0]))
  for (const c of taken) {
    const key = c.toLowerCase()
    if (uses.has(key)) uses.set(key, uses.get(key)! + 1)
  }
  const picks: string[] = []
  for (let n = 0; n < count; n++) {
    let best = palette[0]!
    for (const c of palette) if (uses.get(c.toLowerCase())! < uses.get(best.toLowerCase())!) best = c
    uses.set(best.toLowerCase(), uses.get(best.toLowerCase())! + 1)
    picks.push(best)
  }
  return picks
}
