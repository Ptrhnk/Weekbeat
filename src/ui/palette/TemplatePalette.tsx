import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useLiveQuery } from 'dexie-react-hooks'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useMemo, useState } from 'react'
import { usePersistentToggle } from '@/app/usePersistentToggle'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { byOrder } from '@/domain/library'
import type { Instance, Template } from '@/domain/types'
import { encodeDrag } from '@/ui/dnd/ids'
import { Icon } from '@/ui/icons/icons'
import { TemplateCard } from './TemplateCard'
import './palette.css'

export type TemplatePaletteProps = {
  templates: Template[]
  /** Accepted for call-site compatibility; palette order is manual, not usage. */
  instances: Instance[]
  editingTemplateId?: string
  onEdit: (templateId: string) => void
  onNew: () => void
}

export function TemplatePalette({ templates, editingTemplateId, onEdit, onNew }: TemplatePaletteProps) {
  const [showArchived, setShowArchived] = useState(false)
  const [collapsed, setCollapsed] = usePersistentToggle('calendizer:paletteCollapsed', false)
  const ordered = useMemo(() => byOrder(templates.filter((t) => !t.archived)), [templates])
  const ids = useMemo(
    () => ordered.map((t) => encodeDrag({ kind: 'template', templateId: t.id })),
    [ordered],
  )

  const archived = useLiveQuery(
    async () => (await db.templates.toArray()).filter((t) => t.deletedAt === null && t.archived),
    [],
  ) ?? []

  return (
    <aside className={`palette${collapsed ? ' palette--collapsed' : ''}`}>
      <button
        type="button"
        className="palette__collapse"
        aria-label={collapsed ? 'expand template list' : 'collapse template list'}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
      </button>

      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {ordered.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            editing={editingTemplateId === template.id}
            compact={collapsed}
            onEdit={onEdit}
          />
        ))}
      </SortableContext>
      <button type="button" className="palette__new" onClick={onNew}>
        {collapsed ? '+' : '+ New template'}
      </button>

      {!collapsed && archived.length > 0 && (
        <button type="button" className="palette__new" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
        </button>
      )}

      {!collapsed && showArchived &&
        archived.map((template) => (
          <button
            key={template.id}
            type="button"
            className="template-card template-card--archived"
            aria-label={`unarchive ${template.name}`}
            onClick={() => repo.updateTemplate(template.id, { archived: false })}
          >
            <span><Icon name={template.icon} /></span>
            <span>{template.name}</span>
          </button>
        ))}
    </aside>
  )
}
