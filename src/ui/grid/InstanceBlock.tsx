import { useDraggable } from '@dnd-kit/core'
import { useEffect, useRef, useState } from 'react'
import * as repo from '@/data/repo'
import type { Instance, Template } from '@/domain/types'
import { encodeDrag } from '@/ui/dnd/ids'
import type { Bounds } from './geometry'
import { durationFromDelta, heightFor, topFor } from './geometry'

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

  const [previewDuration, setPreviewDuration] = useState<number | null>(null)
  const resizeStartY = useRef(0)

  // A finished or interrupted resize must never outlive the value it previewed.
  // Once the persisted duration changes — a reset, a nudge, template
  // propagation — drop the preview so the block shows the stored height instead
  // of freezing at a stale preview.
  useEffect(() => {
    setPreviewDuration(null)
  }, [instance.durationMin])

  function onResizePointerDown(event: React.PointerEvent) {
    if (instance.pinned) return
    event.stopPropagation()   // never let the resize handle start a move drag
    event.preventDefault()
    resizeStartY.current = event.clientY
    setPreviewDuration(instance.durationMin)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onResizePointerMove(event: React.PointerEvent) {
    if (previewDuration === null) return
    setPreviewDuration(durationFromDelta(instance.durationMin, event.clientY - resizeStartY.current))
  }

  async function onResizePointerUp() {
    const next = previewDuration
    setPreviewDuration(null)
    if (next === null || next === instance.durationMin) return
    try {
      await repo.resizeInstance(instance.id, next)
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
        top: `${topFor(bounds, instance.startMin)}px`,
        height: `${heightFor(previewDuration ?? instance.durationMin)}px`,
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
        <div
          className="instance-block__resize"
          data-testid={`resize-${instance.id}`}
          aria-label="resize"
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          onPointerCancel={() => setPreviewDuration(null)}
          onLostPointerCapture={() => setPreviewDuration(null)}
        />
      )}
    </div>
  )
}
