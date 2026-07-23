import { useDraggable } from '@dnd-kit/core'
import type { Instance, Template } from '@/domain/types'
import { encodeDrag } from '@/ui/dnd/ids'
import type { Bounds } from './geometry'
import { heightFor, topFor } from './geometry'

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
    data: { label: `${template.icon} ${template.name}` },
  })

  return (
    <div
      ref={setNodeRef}
      className={`instance-block${lanes > 1 ? ' instance-block--overlapping' : ''}${isDragging ? ' instance-block--dragging' : ''}`}
      data-instance-id={instance.id}
      data-testid={`instance-${instance.id}`}
      style={{
        top: `${topFor(bounds, instance.startMin)}px`,
        height: `${heightFor(instance.durationMin)}px`,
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
        <span className="instance-block__lock" aria-label="pinned" role="img">
          🔒
        </span>
      )}
      <span>{template.icon} </span>
      <span>{template.name}</span>
    </div>
  )
}
