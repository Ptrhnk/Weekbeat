import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Archive, Trash2 } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { useUi } from '@/app/store'
import * as repo from '@/data/repo'
import type { Template } from '@/domain/types'
import { heightFor } from '@/ui/grid/geometry'
import { encodeDrag } from '@/ui/dnd/ids'
import { Icon } from '@/ui/icons/icons'

/** "4h", "1h30", "30m" — compact enough for a 190px card. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h${String(rest).padStart(2, '0')}`
}

export type TemplateCardProps = {
  template: Template
  editing?: boolean
  /** Collapsed palette: show only the icon and duration, hide the name. */
  compact?: boolean
  /** Placements in the active routine, named in the delete confirmation. */
  placed?: number
  selected?: boolean
  onEdit: (templateId: string) => void
  onAdditiveSelect?: (templateId: string) => void
  onRangeSelect?: (templateId: string) => void
}

export function TemplateCard({
  template, editing, compact, placed = 0, selected,
  onEdit, onAdditiveSelect, onRangeSelect,
}: TemplateCardProps) {
  // useSortable makes the card both draggable (onto the grid, or to reorder) and
  // a reorder target, and drives the make-room animation while dragging.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: encodeDrag({ kind: 'template', templateId: template.id }),
    // `heightPx` lets the grid outline the space this activity would take at its
    // default length, the same way a dragged instance outlines its own.
    data: {
      label: template.name,
      kind: 'template',
      icon: template.icon,
      name: template.name,
      color: template.color,
      heightPx: heightFor(template.defaultDurationMin),
    },
  })

  return (
    <div
      ref={setNodeRef}
      className={[
        'template-card',
        isDragging ? 'template-card--dragging' : '',
        editing ? 'template-card--editing' : '',
        selected ? 'template-card--selected' : '',
      ].filter(Boolean).join(' ')}
      data-editable="template"
      data-testid={`template-card-${template.id}`}
      title={compact ? template.name : undefined}
      style={{ background: template.color, transform: CSS.Transform.toString(transform), transition }}
      onClick={(event) => {
        // Same grammar as the grid: plain opens, Cmd/Ctrl adds one, Shift takes
        // the run between.
        if (event.shiftKey) onRangeSelect?.(template.id)
        else if (event.metaKey || event.ctrlKey) onAdditiveSelect?.(template.id)
        else onEdit(template.id)
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') onEdit(template.id)
      }}
      {...listeners}
      {...attributes}
    >
      <span className="template-card__icon"><Icon name={template.icon} size={16} /></span>
      {!compact && <span className="template-card__name">{template.name}</span>}
      <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>

      {/* Hover actions. The container stops pointerdown so pressing an icon never
          starts a card drag; each click stops propagation so it never opens the
          editor. */}
      <div className="template-card__actions" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          aria-label={`archive ${template.name}`}
          onClick={(e) => {
            e.stopPropagation()
            void repo.updateTemplate(template.id, { archived: true })
              .then(() => useUi.getState().showToast(`Archived "${template.name}"`, {
                label: 'Undo',
                run: () => repo.updateTemplate(template.id, { archived: false }),
              }))
          }}
        >
          <Archive size={14} />
        </button>
        <button
          type="button"
          aria-label={`delete ${template.name}`}
          onClick={(e) => {
            e.stopPropagation()
            // Deleting an activity takes every placement of it with it, across
            // every routine — and the button sits one hover away from the card
            // you meant to edit. Archiving is the reversible neighbour.
            const also = placed === 1 ? '\n\nIt is placed once in this week.'
              : placed > 1 ? `\n\nIt is placed ${placed} times in this week.`
                : ''
            if (!window.confirm(`Delete "${template.name}"?${also}`)) return
            void repo.deleteTemplate(template.id)
              .then((deletedAt) => useUi.getState().showToast(`Deleted "${template.name}"`, {
                label: 'Undo',
                // Restoring by the stamp brings its placements back with it.
                run: () => repo.restoreTemplate(template.id, deletedAt),
              }))
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  )
}
