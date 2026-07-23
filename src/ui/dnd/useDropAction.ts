import * as repo from '@/data/repo'
import { decodeDrag, decodeSlot } from './ids'

export type DropResult = { ok: true } | { ok: false; message: string }

/**
 * Apply a completed drag. Unparseable ids are a no-op rather than an error:
 * dnd-kit fires drag-end for cancelled drags too.
 */
export async function performDrop(
  routineId: string,
  activeId: string,
  overId: string | null,
): Promise<DropResult> {
  if (overId === null) return { ok: true }
  const source = decodeDrag(activeId)
  const target = decodeSlot(overId)
  if (!source || !target) return { ok: true }

  try {
    if (source.kind === 'template') {
      await repo.addInstance({
        routineId,
        templateId: source.templateId,
        weekday: target.weekday,
        startMin: target.startMin,
      })
    } else {
      await repo.moveInstance(source.instanceId, target.weekday, target.startMin)
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
