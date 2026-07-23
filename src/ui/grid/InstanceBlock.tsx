import { useDraggable } from '@dnd-kit/core'
import { useEffect, useRef, useState } from 'react'
import * as repo from '@/data/repo'
import { SLOT } from '@/domain/time'
import type { Instance, Min, Template } from '@/domain/types'
import { encodeDrag } from '@/ui/dnd/ids'
import type { Bounds } from './geometry'
import { ROW_HEIGHT, durationFromDelta, heightFor, topFor } from './geometry'

type Preview = { startMin: number; durationMin: number }

export type BlockProps = {
  instance: Instance
  template: Template
  bounds: Bounds
  lane: number
  lanes: number
  onSelect?: (instanceId: string) => void
}

export function InstanceBlock({ instance, template, bounds, lane, lanes, onSelect }: BlockProps) {
  const width = 100 / lanes

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: encodeDrag({ kind: 'instance', instanceId: instance.id }),
    disabled: instance.pinned,
    // The overlay renders the block at its real size from this, so a dragged
    // instance keeps its shape instead of collapsing to a label pill.
    data: {
      label: `${template.icon} ${template.name}`,
      kind: 'instance',
      color: template.color,
      heightPx: heightFor(instance.durationMin),
      icon: template.icon,
      name: template.name,
    },
  })

  const [preview, setPreview] = useState<Preview | null>(null)
  const resizeStart = useRef<{ y: number; startMin: number; durationMin: number } | null>(null)

  // A finished or interrupted resize must never outlive the value it previewed.
  // Once the persisted start or duration changes — a reset, a nudge, template
  // propagation — drop the preview so the block shows the stored geometry
  // instead of freezing at a stale preview.
  useEffect(() => {
    setPreview(null)
  }, [instance.startMin, instance.durationMin])

  function beginResize(event: React.PointerEvent) {
    event.stopPropagation()   // never let a resize handle start a move drag
    event.preventDefault()
    resizeStart.current = { y: event.clientY, startMin: instance.startMin, durationMin: instance.durationMin }
    setPreview({ startMin: instance.startMin, durationMin: instance.durationMin })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onBottomMove(event: React.PointerEvent) {
    const start = resizeStart.current
    if (!start) return
    setPreview({ startMin: start.startMin, durationMin: durationFromDelta(start.durationMin, event.clientY - start.y) })
  }

  function onTopMove(event: React.PointerEvent) {
    const start = resizeStart.current
    if (!start) return
    // Drag the top edge: shift the start by whole slots, hold the end fixed.
    const end = start.startMin + start.durationMin
    const slots = Math.round((event.clientY - start.y) / ROW_HEIGHT)
    const startMin = Math.min(Math.max(bounds.start, start.startMin + slots * SLOT), end - SLOT)
    setPreview({ startMin, durationMin: end - startMin })
  }

  function cancelResize() {
    resizeStart.current = null
    setPreview(null)
  }

  async function commitResize(persist: (p: Preview) => Promise<void>) {
    const next = preview
    cancelResize()
    if (!next || (next.startMin === instance.startMin && next.durationMin === instance.durationMin)) return
    try {
      await persist(next)
    } catch {
      // Rejected by the day's bounds; the block simply snaps back.
    }
  }

  return (
    <div
      ref={setNodeRef}
      className={`instance-block${lanes > 1 ? ' instance-block--overlapping' : ''}${isDragging ? ' instance-block--dragging' : ''}`}
      data-instance-id={instance.id}
      data-testid={`instance-${instance.id}`}
      style={{
        top: `${topFor(bounds, (preview?.startMin ?? instance.startMin) as Min)}px`,
        height: `${heightFor(preview?.durationMin ?? instance.durationMin)}px`,
        left: `${lane * width}%`,
        width: `${width}%`,
        background: template.color,
      }}
      onClick={() => onSelect?.(instance.id)}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect?.(instance.id)
      }}
    >
      {instance.pinned && (
        <button
          type="button"
          className="instance-block__lock"
          aria-label="unpin"
          onClick={(event) => {
            event.stopPropagation() // click the lock to unpin, not open the editor
            repo.setPinned(instance.id, false)
          }}
        >
          🔒
        </button>
      )}
      <span>{template.icon} </span>
      <span>{template.name}</span>
      {!instance.pinned && (
        <>
          <div
            className="instance-block__resize instance-block__resize--top"
            data-testid={`resize-top-${instance.id}`}
            aria-label="resize top"
            onPointerDown={beginResize}
            onPointerMove={onTopMove}
            onPointerUp={() => commitResize((p) => repo.reshapeInstance(instance.id, p.startMin as Min, p.durationMin))}
            onPointerCancel={cancelResize}
            onLostPointerCapture={cancelResize}
          />
          <div
            className="instance-block__resize instance-block__resize--bottom"
            data-testid={`resize-${instance.id}`}
            aria-label="resize"
            onPointerDown={beginResize}
            onPointerMove={onBottomMove}
            onPointerUp={() => commitResize((p) => repo.resizeInstance(instance.id, p.durationMin))}
            onPointerCancel={cancelResize}
            onLostPointerCapture={cancelResize}
          />
        </>
      )}
    </div>
  )
}
