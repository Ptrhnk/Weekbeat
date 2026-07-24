import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { affectedInstances, type PropagationMode } from '@/domain/propagation'
import { SLOT } from '@/domain/time'
import type { Template } from '@/domain/types'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { formatDuration } from './TemplateCard'

export const SWATCHES = [
  '#16A34A', '#10B981', '#14B8A6', '#06B6D4', '#0EA5E9', '#2563EB',
  '#6366F1', '#7C3AED', '#9333EA', '#D946EF', '#EC4899', '#F43F5E',
  '#DC2626', '#F97316', '#F59E0B', '#EAB308', '#84CC16', '#B388FF',
  '#F87171', '#38BDF8', '#34D399',
]

const ICON_CHOICES = [
  '🏃', '🚶', '🧘', '🏋️', '🚴', '🏊', '⚽', '🎾',
  '🎿', '⛸️', '🧗', '🎹', '🎸', '🎨', '📚', '✍️',
  '💻', '🧠', '🎧', '🍳', '🍽️', '☕', '🥗', '🛒',
  '😴', '🛁', '🐕', '🌱', '🏖️', '✈️', '📌', '⭐',
]

function IconChoices({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  return (
    <div className="icon-grid">
      {ICON_CHOICES.map((icon) => (
        <button
          key={icon}
          type="button"
          aria-label={`icon ${icon}`}
          aria-pressed={value === icon}
          className={`icon-grid__icon${value === icon ? ' icon-grid__icon--on' : ''}`}
          onClick={() => onPick(icon)}
        >
          {icon}
        </button>
      ))}
    </div>
  )
}

export type TemplateEditorProps = {
  template: Template
  onClose: () => void
}

export function TemplateEditor({ template, onClose }: TemplateEditorProps) {
  const [name, setName] = useState(template.name)
  const [icon, setIcon] = useState(template.icon)
  const [color, setColor] = useState(template.color)
  const [duration, setDuration] = useState(template.defaultDurationMin)
  const [prompting, setPrompting] = useState(false)
  const panelDrag = usePanelDrag()

  // Counts span every routine, because the library is global.
  const placed = useLiveQuery(
    async () => (await db.instances.where('templateId').equals(template.id).toArray())
      .filter((i) => i.deletedAt === null),
    [template.id],
  ) ?? []

  const allCount = affectedInstances(placed, template.id, 'all').length
  const unmodifiedCount = affectedInstances(placed, template.id, 'unmodified').length

  async function saveFields() {
    await repo.updateTemplate(template.id, { name, icon, color })
  }

  async function onSave() {
    await saveFields()
    if (duration !== template.defaultDurationMin) {
      setPrompting(true)
      return
    }
    onClose()
  }

  async function applyDuration(mode: PropagationMode) {
    const { clamped } = await repo.changeTemplateDuration(template.id, duration, mode)
    if (clamped.length > 0) {
      window.alert(`${clamped.length} instance(s) were shortened to fit their day.`)
    }
    setPrompting(false)
    onClose()
  }

  if (prompting) {
    return (
      <div
        className="popover"
        role="dialog"
        aria-label="Duration propagation"
        onPointerDown={panelDrag.onPointerDown}
        style={panelDrag.style}
      >
        <p className="popover__title">Apply the new duration?</p>
        <p className="popover__meta">
          {formatDuration(template.defaultDurationMin)} → {formatDuration(duration)}
        </p>
        <div className="popover__actions">
          <button type="button" onClick={() => applyDuration('unmodified')}>
            Only the {unmodifiedCount} unmodified
          </button>
          <button type="button" onClick={() => applyDuration('all')}>
            All {allCount} instances
          </button>
          <button type="button" onClick={() => applyDuration('none')}>
            Template only
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className="popover"
      role="dialog"
      aria-label="Edit template"
      onPointerDown={panelDrag.onPointerDown}
      style={panelDrag.style}
    >
      <label className="editor__field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label className="editor__field">
        <span>Icon</span>
        <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} />
      </label>
      <IconChoices value={icon} onPick={setIcon} />

      <div className="editor__swatches">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={`colour ${swatch}`}
            aria-pressed={color === swatch}
            className={`editor__swatch${color === swatch ? ' editor__swatch--on' : ''}`}
            style={{ background: swatch }}
            onClick={() => setColor(swatch)}
          />
        ))}
      </div>

      <div className="popover__row">
        <button type="button" onClick={() => setDuration(Math.max(SLOT, duration - SLOT))}>−30m</button>
        <span>{formatDuration(duration)}</span>
        <button type="button" onClick={() => setDuration(duration + SLOT)}>+30m</button>
      </div>

      <div className="popover__actions">
        <button type="button" onClick={onSave}>Save</button>
        <button
          type="button"
          onClick={async () => {
            await repo.updateTemplate(template.id, { archived: true })
            onClose()
          }}
        >
          Archive
        </button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}

export function NewTemplateDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState(ICON_CHOICES[0]!)
  const panelDrag = usePanelDrag()

  return (
    <div
      className="popover"
      role="dialog"
      aria-label="New template"
      onPointerDown={panelDrag.onPointerDown}
      style={panelDrag.style}
    >
      <label className="editor__field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <IconChoices value={icon} onPick={setIcon} />
      <div className="popover__actions">
        <button
          type="button"
          disabled={name.trim() === ''}
          onClick={async () => {
            await repo.createTemplate({
              name: name.trim(), icon, color: SWATCHES[0]!, defaultDurationMin: 60,
            })
            onClose()
          }}
        >
          Create
        </button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
