import type { Instance, Template } from './types'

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
