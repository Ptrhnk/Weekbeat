import { useMemo } from 'react'
import { sortByUsage } from '@/domain/library'
import type { Instance, Template } from '@/domain/types'
import { TemplateCard } from './TemplateCard'
import './palette.css'

export type TemplatePaletteProps = {
  templates: Template[]
  instances: Instance[]
  onEdit: (templateId: string) => void
  onNew: () => void
}

export function TemplatePalette({ templates, instances, onEdit, onNew }: TemplatePaletteProps) {
  const ordered = useMemo(() => sortByUsage(templates, instances), [templates, instances])

  return (
    <aside className="palette">
      {ordered.map((template) => (
        <TemplateCard key={template.id} template={template} onEdit={onEdit} />
      ))}
      <button type="button" className="palette__new" onClick={onNew}>
        + New template
      </button>
    </aside>
  )
}
