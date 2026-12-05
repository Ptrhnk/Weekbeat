import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { record, recordStep } from '@/data/history'
import { undoAction } from '@/app/useHistory'
import { byOrder, pickColors } from '@/domain/library'
import type { Instance, Template } from '@/domain/types'
import { useUi } from '@/app/store'
import { templatesInRange } from '@/domain/selection'
import { encodeDrag } from '@/ui/dnd/ids'
import { Icon } from '@/ui/icons/icons'
import { TemplateCard } from './TemplateCard'
import { SWATCHES } from './TemplateEditor'
import './palette.css'

export type TemplatePaletteProps = {
  templates: Template[]
  /** Accepted for call-site compatibility; palette order is manual, not usage. */
  instances: Instance[]
  /** Collapsed rail (icon + duration only). Owned by the parent so the caret that
   *  toggles it can live in the divider between the palette and the grid. */
  collapsed?: boolean
  /** Out of sight (still mounted, so the column can animate). */
  hidden?: boolean
  editingTemplateId?: string
  /** Merging prefers activities already placed in this routine. */
  routineId?: string
  onEdit: (templateId: string) => void
  onNew: () => void
}

/** The palette in a random order, so each recolor tries a different mix among
 *  the equally unused colours. */
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export function TemplatePalette({ templates, instances, collapsed = false, hidden = false, editingTemplateId, routineId, onEdit, onNew }: TemplatePaletteProps) {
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

  const selection = useUi((s) => s.templateSelection)
  const anchorId = useUi((s) => s.templateAnchorId)
  const setSelection = useUi((s) => s.setTemplateSelection)
  const setAnchor = useUi((s) => s.setTemplateAnchor)
  const clearSelection = useUi((s) => s.clearTemplateSelection)
  const showToast = useUi((s) => s.showToast)

  function additiveSelect(id: string) {
    setSelection(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id])
    setAnchor(id)
  }

  function rangeSelect(id: string) {
    setSelection(templatesInRange(ordered, anchorId ?? selection[selection.length - 1] ?? null, id))
    // A run is a batch, not an edit: close the editor the first click opened.
    useUi.getState().close()
  }

  // A plain click opens the editor and also marks where a Shift run starts, so
  // "click one, Shift-click another" takes everything between.
  function openAndAnchor(id: string) {
    clearSelection()
    setAnchor(id)
    onEdit(id)
  }

  // New colours for the selection: distinct from each other and, while any
  // remain, from the rest of the visible list. The selection stays, so pressing
  // again rolls another mix.
  function recolorSelection() {
    const chosen = templates.filter((t) => selection.includes(t.id))
    const others = templates.filter((t) => !t.archived && !selection.includes(t.id)).map((t) => t.color)
    const colors = pickColors(shuffled(SWATCHES), others, chosen.length)
    const label = chosen.length === 1 ? `"${chosen[0]!.name}"` : `${chosen.length} activities`
    void recordStep('Recolor', () => Promise.all(chosen.map((t, i) => repo.updateTemplate(t.id, { color: colors[i]! }))))
      .then(({ stepId }) => showToast(`Recolored ${label}`, undoAction(stepId)))
  }

  function deleteSelection() {
    const names = templates.filter((t) => selection.includes(t.id)).map((t) => t.name)
    const label = names.length === 1 ? `"${names[0]}"` : `${names.length} activities`
    if (!window.confirm(`Delete ${label}? Their placements go too.`)) return

    void recordStep('Delete activity', () => Promise.all(selection.map((id) => repo.deleteTemplate(id))))
      .then(({ stepId }) => showToast(`Deleted ${label}`, undoAction(stepId)))
    clearSelection()
  }

  // A press anywhere that is not a card drops the selection — the grid, the
  // bar, empty palette space. Presses on a card are left alone: that is either
  // a plain click (handled below), a Cmd/Shift extension, or one of the card's
  // own hover actions.
  useEffect(() => {
    if (selection.length === 0) return
    function onDown(event: PointerEvent) {
      if ((event.target as HTMLElement).closest('.template-card, .palette__batch')) return
      clearSelection()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [selection.length, clearSelection])

  // A hidden list keeps no selection: Backspace below would delete activities
  // nobody can see.
  useEffect(() => {
    if (hidden && selection.length > 0) clearSelection()
  }, [hidden, selection.length, clearSelection])

  // Backspace/Delete removes the selection. Ignored while typing, or the key
  // would delete activities out from under a name being edited.
  useEffect(() => {
    if (selection.length === 0) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Backspace' && event.key !== 'Delete') return
      const el = event.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable]')) return
      event.preventDefault()
      deleteSelection()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const archived = useLiveQuery(
    async () => (await db.templates.toArray()).filter((t) => t.deletedAt === null && t.archived),
    [],
  ) ?? []

  return (
    <aside className={`palette${collapsed ? ' palette--collapsed' : ''}`}>
      {!collapsed && selection.length > 0 && (
        // Exempt from the outside-press reset below, or pressing it would drop
        // the selection before the click lands.
        <div className="palette__batch">
          <button type="button" className="palette__merge" onClick={recolorSelection}>
            Recolor {selection.length} selected
          </button>
          <button type="button" className="palette__merge palette__delete" onClick={deleteSelection}>
            Delete {selection.length} selected
          </button>
        </div>
      )}
      {!collapsed && duplicates > 0 && (
        <button
          type="button"
          className="palette__merge"
          onClick={() => {
            const n = `${duplicates} duplicate ${duplicates === 1 ? 'activity' : 'activities'}`
            if (!window.confirm(`Merge ${n}? Their placements move onto the activity you are already using.`)) return
            void record('Merge duplicates', () => repo.mergeDuplicateActivities(routineId)).then(({ removed }) => {
              showToast(removed === 1 ? 'Merged 1 duplicate activity' : `Merged ${removed} duplicate activities`)
            })
          }}
        >
          Merge {duplicates} duplicate{duplicates === 1 ? '' : 's'}
        </button>
      )}

      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {ordered.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            editing={editingTemplateId === template.id}
            compact={collapsed}
            placed={placedCount.get(template.id) ?? 0}
            routineId={routineId}
            selected={selection.includes(template.id)}
            onEdit={openAndAnchor}
            onAdditiveSelect={additiveSelect}
            onRangeSelect={rangeSelect}
          />
        ))}
      </SortableContext>
      <button type="button" className="palette__new" onClick={onNew}>
        {collapsed ? '+' : '+ New activity'}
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
            onClick={() => {
              void record('Restore activity', () => repo.updateTemplate(template.id, { archived: false }))
                .then(() => showToast(`Restored "${template.name}"`))
            }}
          >
            <span><Icon name={template.icon} /></span>
            <span>{template.name}</span>
          </button>
        ))}
    </aside>
  )
}
