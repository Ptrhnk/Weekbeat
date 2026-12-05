import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { durationThatFits } from '@/domain/collision'
import { rankForSlot } from '@/domain/library'
import { format } from '@/domain/time'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { Icon } from '@/ui/icons/icons'
import { formatDuration } from '@/ui/palette/TemplateCard'
import './suggester.css'

export type ActivitySuggesterProps = {
  routine: Routine
  weekday: Weekday
  startMin: Min
  templates: Template[]
  instances: Instance[]
  onClose: () => void
  /** Chosen the create row: the shell opens the New Activity dialog with this name. */
  onCreate: (name: string) => void
  /** The row the keyboard is on, so a host can sketch it on the grid. */
  onHighlightChange?: (template: Template | null) => void
  /** Extra class on the root, for the shell that positions it. */
  className?: string
}

export function ActivitySuggester({
  routine, weekday, startMin, templates, instances,
  onClose, onCreate, onHighlightChange, className,
}: ActivitySuggesterProps) {
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const shown = useMemo(
    () => rankForSlot(templates, instances, { weekday, startMin }, query),
    [templates, instances, weekday, startMin, query],
  )
  // The create row is a row of the list: the highlight walks onto it and Enter
  // takes it, so a name nobody has used yet needs no reach for the mouse.
  const creating = query.trim().length > 0
  const rows = creating ? shown.length + 1 : shown.length
  const index = Math.min(highlight, Math.max(rows - 1, 0))
  const highlighted = shown[index] ?? null

  // Typing changes what the list holds, so the highlight goes back to the top
  // rather than pointing at whatever now happens to sit at that position.
  useEffect(() => { setHighlight(0) }, [query])

  useEffect(() => { inputRef.current?.focus() }, [])

  useEffect(() => { onHighlightChange?.(highlighted) }, [highlighted, onHighlightChange])

  /**
   * How long the activity can be here. A slot near the end of the day has less
   * room than the activity's usual length, and the honest answer is a shorter
   * block rather than a refusal.
   */
  function durationAt(template: Template): number {
    return durationThatFits(routine, weekday, startMin, template.defaultDurationMin)
  }

  async function place(template: Template) {
    try {
      await record('Add session', () => repo.addInstance({
        routineId: routine.id,
        templateId: template.id,
        weekday,
        startMin,
        durationMin: durationAt(template),
      }))
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  function take(at: number) {
    const template = shown[at]
    if (template) void place(template)
    else if (creating) onCreate(query.trim())
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // Held off the window, where the same keys nudge the New Activity sketch.
      event.preventDefault()
      event.stopPropagation()
      const next = index + (event.key === 'ArrowDown' ? 1 : -1)
      setHighlight(Math.min(Math.max(next, 0), Math.max(rows - 1, 0)))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      take(index)
    }
  }

  return (
    <div
      className={`suggester${className ? ` ${className}` : ''}`}
      role="dialog"
      aria-label={`Add at ${format(startMin)}`}
      onKeyDown={onKeyDown}
    >
      {error && <p className="settings__error" role="alert">{error}</p>}

      {/* Search and the way out share a fixed row: only the list below scrolls,
          so Cancel is reachable however many activities the routine has. */}
      <div className="suggester__head">
        <input
          ref={inputRef}
          className="suggester__search"
          aria-label="Search"
          placeholder="Search activities"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="button" className="suggester__cancel" onClick={onClose}>Cancel</button>
      </div>

      <div className="suggester__list">
        {shown.map((template, at) => (
          <button
            key={template.id}
            type="button"
            data-testid="suggester-row"
            aria-current={at === index ? 'true' : undefined}
            className={`template-card suggester__row${at === index ? ' suggester__row--on' : ''}`}
            style={{ ['--c' as string]: template.color } as CSSProperties}
            onPointerEnter={() => setHighlight(at)}
            onClick={() => place(template)}
          >
            <span><Icon name={template.icon} /></span>
            <span>{template.name}</span>
            <span className="template-card__duration">{formatDuration(durationAt(template))}</span>
          </button>
        ))}

        {creating && (
          <button
            type="button"
            className={`suggester__create${index === shown.length ? ' suggester__row--on' : ''}`}
            aria-current={index === shown.length ? 'true' : undefined}
            onPointerEnter={() => setHighlight(shown.length)}
            onClick={() => onCreate(query.trim())}
          >
            + Create “{query.trim()}”
          </button>
        )}
      </div>
    </div>
  )
}
