import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { decodeDrag, decodeSlot } from './ids'

export type DropResult =
  | { ok: true; added?: number; skipped?: number }
  | { ok: false; message: string }

/**
 * Apply a completed drag. Unparseable ids are a no-op rather than an error:
 * dnd-kit fires drag-end for cancelled drags too.
 */
export async function performDrop(
  routineId: string,
  activeId: string,
  overId: string | null,
  /** Palette selection, when the dragged card is part of one. */
  templateRun?: string[],
): Promise<DropResult> {
  if (overId === null) return { ok: true }
  const source = decodeDrag(activeId)
  const target = decodeSlot(overId)
  if (!source || !target) return { ok: true }

  try {
    if (source.kind === 'template') {
      // Dragging one of a selection places the whole run, back to back from the
      // slot it landed on.
      const run = templateRun && templateRun.length > 1 && templateRun.includes(source.templateId)
        ? templateRun
        : [source.templateId]
      const { added, skipped } = await record('Add session', () => repo.addInstanceRun({
        routineId,
        templateIds: run,
        weekday: target.weekday,
        startMin: target.startMin,
      }))
      if (added === 0) return { ok: false, message: 'That does not fit before the day ends.' }
      return { ok: true, added, skipped }
    } else {
      await record('Move', () => repo.moveInstance(source.instanceId, target.weekday, target.startMin))
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
