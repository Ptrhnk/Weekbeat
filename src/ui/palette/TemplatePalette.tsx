import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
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
  const [showArchived, setShowArchived] = useState(false)
  const ordered = useMemo(() => sortByUsage(templates, instances), [templates, instances])

  const archived = useLiveQuery(
    async () => (await db.templates.toArray()).filter((t) => t.deletedAt === null && t.archived),
    [],
  ) ?? []

  return (
    <aside className="palette">
      {ordered.map((template) => (
        <TemplateCard key={template.id} template={template} onEdit={onEdit} />
      ))}
      <button type="button" className="palette__new" onClick={onNew}>
        + New template
      </button>

      {archived.length > 0 && (
        <button type="button" className="palette__new" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
        </button>
      )}

      {showArchived &&
        archived.map((template) => (
          <button
            key={template.id}
            type="button"
            className="template-card template-card--archived"
            aria-label={`unarchive ${template.name}`}
            onClick={() => repo.updateTemplate(template.id, { archived: false })}
          >
            <span>{template.icon}</span>
            <span>{template.name}</span>
          </button>
        ))}
    </aside>
  )
}
