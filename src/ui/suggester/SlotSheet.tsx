import { useMemo, useState } from 'react'
import * as repo from '@/data/repo'
import { sortByUsage } from '@/domain/library'
import { format } from '@/domain/time'
import type { Instance, Min, Template, Weekday } from '@/domain/types'
import { Icon } from '@/ui/icons/icons'
import { formatDuration } from '@/ui/palette/TemplateCard'

export type SlotSheetProps = {
  routineId: string
  weekday: Weekday
  startMin: Min
  templates: Template[]
  instances: Instance[]
  onClose: () => void
}

export function SlotSheet({
  routineId, weekday, startMin, templates, instances, onClose,
}: SlotSheetProps) {
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  const ordered = useMemo(() => sortByUsage(templates, instances), [templates, instances])
  const shown = ordered.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()))

  async function place(template: Template) {
    try {
      await repo.addInstance({ routineId, templateId: template.id, weekday, startMin })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  return (
    <div className="sheet" role="dialog" aria-label={`Add at ${format(startMin)}`}>
      {error && <p className="settings__error" role="alert">{error}</p>}

      {/* Search and the way out share a fixed row: only the list below scrolls,
          so Cancel is reachable however many activities the routine has. */}
      <div className="sheet__head">
        <input
          className="sheet__search"
          aria-label="Search"
          placeholder="Search templates"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="button" className="sheet__cancel" onClick={onClose}>Cancel</button>
      </div>

      <div className="sheet__list">
        {shown.map((template) => (
          <button
            key={template.id}
            type="button"
            className="template-card"
            style={{ background: template.color }}
            onClick={() => place(template)}
          >
            <span><Icon name={template.icon} /></span>
            <span>{template.name}</span>
            <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
