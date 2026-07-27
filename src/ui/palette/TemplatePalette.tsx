import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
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
  /** Collapsed rail (icon + duration only). Owned by the parent so the caret that
   *  toggles it can live in the divider between the palette and the grid. */
  collapsed?: boolean
  editingTemplateId?: string
  /** Merging prefers activities already placed in this routine. */
  routineId?: string
  onEdit: (templateId: string) => void
  onNew: () => void
}

export function TemplatePalette({ templates, instances, collapsed = false, editingTemplateId, routineId, onEdit, onNew }: TemplatePaletteProps) {
  const [showArchived, setShowArchived] = useState(false)
  const ordered = useMemo(() => byOrder(templates.filter((t) => !t.archived)), [templates])
  const ids = useMemo(
    () => ordered.map((t) => encodeDrag({ kind: 'template', templateId: t.id })),
    [ordered],
  )

  // How many placements each activity has, so deleting one can say what it takes
  // with it. Counted across the active routine only — the confirm names that.
  const placedCount = useMemo(() => {
    const counts = new Map<string, number>()
    for (const i of instances) counts.set(i.templateId, (counts.get(i.templateId) ?? 0) + 1)
    return counts
  }, [instances])

  // Only offered when there is something to merge — a permanent button for a
  // problem you do not have is just clutter.
  const duplicates = useMemo(() => {
    const seen = new Map<string, number>()
    for (const t of templates.filter((x) => !x.archived)) {
      const key = t.name.trim().toLowerCase()
      seen.set(key, (seen.get(key) ?? 0) + 1)
    }
    return [...seen.values()].reduce((n, count) => n + Math.max(0, count - 1), 0)
  }, [templates])

  const archived = useLiveQuery(
    async () => (await db.templates.toArray()).filter((t) => t.deletedAt === null && t.archived),
    [],
  ) ?? []

  return (
    <aside className={`palette${collapsed ? ' palette--collapsed' : ''}`}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {ordered.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            editing={editingTemplateId === template.id}
            compact={collapsed}
            placed={placedCount.get(template.id) ?? 0}
            onEdit={onEdit}
          />
        ))}
      </SortableContext>
      <button type="button" className="palette__new" onClick={onNew}>
        {collapsed ? '+' : '+ New activity'}
      </button>

      {!collapsed && duplicates > 0 && (
        <button
          type="button"
          className="palette__merge"
          onClick={() => {
            const n = `${duplicates} duplicate ${duplicates === 1 ? 'activity' : 'activities'}`
            if (!window.confirm(`Merge ${n}? Their placements move onto the activity you are already using.`)) return
            void repo.mergeDuplicateActivities(routineId)
          }}
        >
          Merge {duplicates} duplicate{duplicates === 1 ? '' : 's'}
        </button>
      )}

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
