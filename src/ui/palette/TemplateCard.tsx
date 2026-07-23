import type { Template } from '@/domain/types'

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
  onEdit: (templateId: string) => void
}

export function TemplateCard({ template, onEdit }: TemplateCardProps) {
  return (
    <button
      type="button"
      className="template-card"
      data-testid={`template-card-${template.id}`}
      style={{ background: template.color }}
      onClick={() => onEdit(template.id)}
    >
      <span>{template.icon}</span>
      <span>{template.name}</span>
      <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>
    </button>
  )
}
