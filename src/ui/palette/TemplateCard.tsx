import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type KeyboardEvent } from 'react'
import { useUi } from '@/app/store'
import * as repo from '@/data/repo'
import { record, recordStep } from '@/data/history'
import { undoAction } from '@/app/useHistory'
import type { Template } from '@/domain/types'
import { ContextMenu } from '@/ui/common/ContextMenu'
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
  /** The open routine, so the menu can offer to propagate within it alone. */
  routineId?: string
  selected?: boolean
  onEdit: (templateId: string) => void
  onAdditiveSelect?: (templateId: string) => void
  onRangeSelect?: (templateId: string) => void
}

export function TemplateCard({
  template, editing, compact, placed = 0, routineId, selected,
  onEdit, onAdditiveSelect, onRangeSelect,
}: TemplateCardProps) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)

  function archive() {
    void recordStep('Archive activity', () => repo.updateTemplate(template.id, { archived: true }))
      .then(({ stepId }) => useUi.getState().showToast(`Archived "${template.name}"`, undoAction(stepId)))
  }

  function remove() {
    // Deleting an activity takes every placement of it with it, across every
    // routine. Archiving is the reversible neighbour, and the toast offers the
    // way back, but the count is worth seeing before the fact rather than after.
    const also = placed === 1 ? '\n\nIt is placed once in this week.'
      : placed > 1 ? `\n\nIt is placed ${placed} times in this week.`
        : ''
    if (!window.confirm(`Delete "${template.name}"?${also}`)) return
    // The step holds the placements and log the deletion buried, so Undo
    // brings them back with the activity.
    void recordStep('Delete activity', () => repo.deleteTemplate(template.id))
      .then(({ stepId }) => useUi.getState().showToast(`Deleted "${template.name}"`, undoAction(stepId)))
  }

  /** Push this activity's default length onto the instances already placed. */
  function propagate(scope?: { routineId: string }) {
    void record('Apply length', () => repo.changeTemplateDuration(template.id, template.defaultDurationMin, 'all', scope))
      .then(({ clamped }) => useUi.getState().showToast(
        clamped.length > 0
          ? `Set every "${template.name}" to ${formatDuration(template.defaultDurationMin)} — ${clamped.length} shortened to fit the day`
          : `Set every "${template.name}" to ${formatDuration(template.defaultDurationMin)}`,
      ))
  }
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
      data-tip={compact ? template.name : undefined}
      style={{
        // The fill and rail are derived from this in CSS, exactly as a grid
        // block derives its own.
        ['--c' as string]: template.color,
        transform: CSS.Transform.toString(transform),
        transition,
      }}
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
      // Right-click (and long-press, which browsers report the same way) opens
      // the actions. They used to be icons that appeared on hover, which meant
      // delete sat one hover away from the card you meant to edit — and left
      // nowhere to put anything else.
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setMenuAt({ x: event.clientX, y: event.clientY })
      }}
      {...listeners}
      {...attributes}
    >
      <span className="template-card__icon"><Icon name={template.icon} size={16} /></span>
      {/* Kept in the rail, faded out (palette.css), so it can fade back as the
          column widens; the tooltip carries the name there. */}
      <span className="template-card__name" aria-hidden={compact || undefined}>{template.name}</span>
      <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>

      {menuAt && (
        <ContextMenu
          at={menuAt}
          label={`Actions for ${template.name}`}
          onClose={() => setMenuAt(null)}
          items={[
            {
              label: `Set every instance to ${formatDuration(template.defaultDurationMin)}`,
              onSelect: () => propagate(),
            },
            ...(routineId ? [{
              label: `Set this routine's instances to ${formatDuration(template.defaultDurationMin)}`,
              onSelect: () => propagate({ routineId }),
            }] : []),
            { label: 'Archive', onSelect: archive },
            { label: 'Delete', onSelect: remove, danger: true },
          ]}
        />
      )}
    </div>
  )
}
