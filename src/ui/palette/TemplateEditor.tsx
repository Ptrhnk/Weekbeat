import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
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

export type IconCategory = { name: string; tab: string; icons: string[] }

export const ICON_CATEGORIES: IconCategory[] = [
  { name: 'Sport', tab: '🏃', icons: [
    '🏃', '🚶', '🧘', '🏋️', '🚴', '🏊', '⚽', '🎾',
    '🎿', '⛸️', '🧗', '🤸', '🥊', '🏀', '⚾', '🏐',
    '🏓', '🏸', '🥋', '🏄', '🚣', '🏇', '🤾', '⛳',
  ] },
  { name: 'Mind & Work', tab: '💻', icons: [
    '💻', '🧠', '📚', '✍️', '📖', '📝', '🎓', '🔬',
    '🧪', '💼', '📊', '📈', '🖥️', '⌨️', '📱', '♟️',
    '🧩', '💡', '🗒️', '🗂️',
  ] },
  { name: 'Music & Art', tab: '🎨', icons: [
    '🎹', '🎸', '🎨', '🎧', '🎤', '🎬', '🎭', '🎻',
    '🥁', '🎺', '🎷', '🪕', '🎼', '🖌️', '📷', '🎮',
    '🕹️', '🪘',
  ] },
  { name: 'Food & Drink', tab: '🍽️', icons: [
    '🍳', '🍽️', '☕', '🥗', '🛒', '🍎', '🥑', '🍕',
    '🍜', '🍰', '🍺', '🍷', '🧋', '🥤', '🍫', '🥪',
    '🥘', '🍲', '🫖', '🥐',
  ] },
  { name: 'Home & Care', tab: '🛁', icons: [
    '😴', '🛁', '🚿', '🧹', '🧺', '🛏️', '🪥', '💊',
    '🩺', '🧴', '🧼', '🧽', '🪒', '💅', '🧖', '🛋️',
    '🕯️', '🧵',
  ] },
  { name: 'Nature & Travel', tab: '🌱', icons: [
    '🌱', '🏖️', '✈️', '🐕', '🐈', '🌳', '🌊', '⛰️',
    '🏕️', '🚗', '🚆', '🚲', '🌸', '☀️', '🌙', '🔥',
    '🐾', '🗺️', '🧭', '🏔️',
  ] },
  { name: 'Symbols', tab: '⭐', icons: [
    '📌', '⭐', '❤️', '🔔', '✅', '🎯', '🔑', '💰',
    '📅', '⏰', '🎁', '🏆', '🔮', '💤', '♻️', '🚩',
    '⚡', '🌟', '❗', '✔️',
  ] },
]

/** Flat list of every icon, in category order. `ICON_CHOICES[0]` is the default. */
export const ICON_CHOICES = ICON_CATEGORIES.flatMap((c) => c.icons)

/** Index of the category holding an icon, defaulting to the first. */
function categoryOf(icon: string): number {
  const index = ICON_CATEGORIES.findIndex((c) => c.icons.includes(icon))
  return index === -1 ? 0 : index
}

function IconChoices({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  // Open on the current icon's category; browsing after that keeps the chosen tab.
  const [category, setCategory] = useState(() => categoryOf(value))
  const active = ICON_CATEGORIES[category]!

  return (
    <div className="icon-picker">
      <div className="icon-tabs" role="tablist">
        {ICON_CATEGORIES.map((cat, index) => (
          <button
            key={cat.name}
            type="button"
            role="tab"
            title={cat.name}
            aria-label={`category ${cat.name}`}
            aria-selected={index === category}
            className={`icon-tab${index === category ? ' icon-tab--on' : ''}`}
            onClick={() => setCategory(index)}
          >
            {cat.tab}
          </button>
        ))}
      </div>
      <p className="icon-picker__label" data-testid="icon-category-label">{active.name}</p>
      <div className="icon-grid">
        {active.icons.map((icon) => (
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

  function saveNameIfChanged() {
    if (name !== template.name) return repo.updateTemplate(template.id, { name })
  }

  // Name/icon/colour autosave as they change; the duration is deferred and only
  // applied through the propagation prompt, which fires when the panel closes.
  function requestClose() {
    // Flush the name here too: a click-away can unmount the input before its own
    // blur handler runs, which would otherwise drop an unsaved rename.
    saveNameIfChanged()
    if (duration !== template.defaultDurationMin) {
      setPrompting(true)
      return
    }
    onClose()
  }

  // Click-away closes the panel (routing through requestClose so a dirty duration
  // still prompts). A pointerdown on another editable card/block is left alone —
  // its own onClick switches the editor to it. A ref holds the latest
  // requestClose so the once-attached listener never flushes a stale name.
  const requestCloseRef = useRef(requestClose)
  requestCloseRef.current = requestClose
  useEffect(() => {
    function onDown(event: PointerEvent) {
      const el = event.target as HTMLElement
      if (el.closest('[data-editable]')) return
      requestCloseRef.current()
    }
    const id = setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', onDown) }
  }, [])

  // A press anywhere on the panel that is not the name field blurs it, so clicking
  // the panel (background, an icon, a swatch) commits an in-progress rename via
  // the input's onBlur.
  function onPanelPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!(event.target as HTMLElement).closest('input, textarea')) {
      (document.activeElement as HTMLElement | null)?.blur()
    }
    panelDrag.onPointerDown(event)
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
        data-editable="panel"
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
      onPointerDown={onPanelPointerDown}
      style={panelDrag.style}
      data-editable="panel"
    >
      <button type="button" className="popover__close" aria-label="close" onClick={requestClose}>×</button>

      <div className="editor__identity">
        <span className="editor__icon-preview" aria-hidden="true">{icon}</span>
        <input
          aria-label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveNameIfChanged}
        />
      </div>

      <IconChoices
        value={icon}
        onPick={(next) => { setIcon(next); repo.updateTemplate(template.id, { icon: next }) }}
      />

      <div className="editor__swatches">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={`colour ${swatch}`}
            aria-pressed={color === swatch}
            className={`editor__swatch${color === swatch ? ' editor__swatch--on' : ''}`}
            style={{ background: swatch }}
            onClick={() => { setColor(swatch); repo.updateTemplate(template.id, { color: swatch }) }}
          />
        ))}
      </div>

      <div className="popover__row">
        <button type="button" onClick={() => setDuration(Math.max(SLOT, duration - SLOT))}>−30m</button>
        <span>{formatDuration(duration)}</span>
        <button type="button" onClick={() => setDuration(duration + SLOT)}>+30m</button>
      </div>

      <div className="popover__actions">
        <button
          type="button"
          onClick={async () => {
            await repo.updateTemplate(template.id, { archived: true })
            onClose()
          }}
        >
          Archive
        </button>
        <button
          type="button"
          className="popover__danger"
          onClick={async () => {
            await repo.deleteTemplate(template.id)
            onClose()
          }}
        >
          Delete
        </button>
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
