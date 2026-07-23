import type { Min, Weekday } from '@/domain/types'

export type DragSource =
  | { kind: 'template'; templateId: string }
  | { kind: 'instance'; instanceId: string }

export type SlotTarget = { weekday: Weekday; startMin: Min }

/** Only the first separator is significant, so entity ids may contain colons. */
export function encodeDrag(source: DragSource): string {
  return source.kind === 'template'
    ? `template:${source.templateId}`
    : `instance:${source.instanceId}`
}

export function decodeDrag(id: string): DragSource | null {
  const separator = id.indexOf(':')
  if (separator === -1) return null
  const kind = id.slice(0, separator)
  const rest = id.slice(separator + 1)
  if (rest === '') return null
  if (kind === 'template') return { kind: 'template', templateId: rest }
  if (kind === 'instance') return { kind: 'instance', instanceId: rest }
  return null
}

export function encodeSlot(weekday: Weekday, startMin: Min): string {
  return `slot:${weekday}:${startMin}`
}

export function decodeSlot(id: string): SlotTarget | null {
  const parts = id.split(':')
  if (parts.length !== 3 || parts[0] !== 'slot') return null
  const weekday = Number(parts[1])
  const startMin = Number(parts[2])
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null
  if (!Number.isInteger(startMin) || startMin < 0) return null
  return { weekday: weekday as Weekday, startMin: startMin as Min }
}
