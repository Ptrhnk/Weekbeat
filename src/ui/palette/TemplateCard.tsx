import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Template } from '@/domain/types'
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
  onEdit: (templateId: string) => void
}

export function TemplateCard({ template, editing, onEdit }: TemplateCardProps) {
  // useSortable makes the card both draggable (onto the grid, or to reorder) and
  // a reorder target, and drives the make-room animation while dragging.
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: encodeDrag({ kind: 'template', templateId: template.id }),
    data: { label: template.name, icon: template.icon, name: template.name },
  })

  return (
    <button
      type="button"
      ref={setNodeRef}
      className={`template-card${isDragging ? ' template-card--dragging' : ''}${editing ? ' template-card--editing' : ''}`}
      data-editable="template"
      data-testid={`template-card-${template.id}`}
      style={{ background: template.color, transform: CSS.Transform.toString(transform), transition }}
      onClick={() => onEdit(template.id)}
      {...listeners}
      {...attributes}
    >
      <span className="template-card__icon"><Icon name={template.icon} /></span>
      <span>{template.name}</span>
      <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>
    </button>
  )
}
