import { useState } from 'react'
import * as repo from '@/data/repo'
import { MAX_DAY_END, format, parse } from '@/domain/time'
import { WEEKDAYS, WEEKDAY_LABELS, type IconStyle, type Min, type Routine, type SuggesterMode, type Weekday } from '@/domain/types'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import './routines.css'

type OverrideDraft = Partial<Record<Weekday, { start: string; end: string }>>

/** "" means "no override". `format` already renders 1440 as "00:00". */
function toField(value: Min | undefined): string {
  return value === undefined ? '' : format(value)
}

export function RoutineSettings({ routine, onClose }: { routine: Routine; onClose: () => void }) {
  const [name, setName] = useState(routine.name)
  const [dayStart, setDayStart] = useState(format(routine.dayStart))
  const [dayEnd, setDayEnd] = useState(toField(routine.dayEnd))
  const [mode, setMode] = useState<SuggesterMode>(routine.suggesterMode)
  const [iconStyle, setIconStyle] = useState<IconStyle>(routine.iconStyle)
  const [error, setError] = useState<string | null>(null)
  const panelDrag = usePanelDrag()
  const [overrides, setOverrides] = useState<OverrideDraft>(() => {
    const draft: OverrideDraft = {}
    for (const day of WEEKDAYS) {
      draft[day] = {
        start: toField(routine.dayOverrides[day]?.start),
        end: toField(routine.dayOverrides[day]?.end),
      }
    }
    return draft
  })

  /** "00:00" in an end field means midnight at the *end* of the day, i.e. 1440. */
  function parseEnd(value: string): Min {
    const minutes = parse(value)
    return (minutes === 0 ? 1440 : minutes) as Min
  }

  async function onSave() {
    let start: Min
    let end: Min
    // Every string→Min parse belongs under one guard: the per-day overrides can
    // hold garbage just as the day bounds can, and an unguarded throw here would
    // silently drop the whole save with no feedback.
    const dayOverrides: Routine['dayOverrides'] = {}
    try {
      start = parse(dayStart)
      end = parseEnd(dayEnd)
      for (const day of WEEKDAYS) {
        const draft = overrides[day]
        if (!draft) continue
        const entry: { start?: Min; end?: Min } = {}
        if (draft.start !== '') entry.start = parse(draft.start)
        if (draft.end !== '') entry.end = parseEnd(draft.end)
        if (entry.start !== undefined || entry.end !== undefined) dayOverrides[day] = entry
      }
    } catch {
      setError('Times must be in HH:MM form.')
      return
    }
    if (end <= start) {
      setError('The day end must be after the day start.')
      return
    }
    if (end > MAX_DAY_END) {
      setError('The day cannot end later than 29:00.')
      return
    }

    await repo.updateRoutine(routine.id, {
      name, dayStart: start, dayEnd: end, dayOverrides, suggesterMode: mode, iconStyle,
    })
    onClose()
  }

  return (
    <div
      className="popover"
      role="dialog"
      aria-label="Routine settings"
      onPointerDown={panelDrag.onPointerDown}
      style={panelDrag.style}
    >
      {error && <p className="settings__error" role="alert">{error}</p>}

      <label className="editor__field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <div className="settings__grid">
        <label>
          <span>Day starts</span>
          <input aria-label="Day starts" value={dayStart} onChange={(e) => setDayStart(e.target.value)} />
        </label>
        <label>
          <span>Day ends</span>
          <input aria-label="Day ends" value={dayEnd} onChange={(e) => setDayEnd(e.target.value)} />
        </label>
      </div>

      <div className="settings__grid">
        {WEEKDAYS.map((day) => (
          <label key={day}>
            <span>{WEEKDAY_LABELS[day]} starts</span>
            <input
              aria-label={`${WEEKDAY_LABELS[day]} starts`}
              value={overrides[day]?.start ?? ''}
              placeholder="—"
              onChange={(e) =>
                setOverrides({ ...overrides, [day]: { start: e.target.value, end: overrides[day]?.end ?? '' } })
              }
            />
          </label>
        ))}
      </div>

      <div className="editor__field">
        <span>Icon style</span>
        <div className="settings__toggle" role="group" aria-label="Icon style">
          <button
            type="button"
            aria-pressed={iconStyle === 'mono'}
            className={`settings__toggle-btn${iconStyle === 'mono' ? ' settings__toggle-btn--on' : ''}`}
            onClick={() => setIconStyle('mono')}
          >
            Monochrome
          </button>
          <button
            type="button"
            aria-pressed={iconStyle === 'color'}
            className={`settings__toggle-btn${iconStyle === 'color' ? ' settings__toggle-btn--on' : ''}`}
            onClick={() => setIconStyle('color')}
          >
            Colorful
          </button>
        </div>
      </div>

      <label className="editor__field">
        <span>Phone suggester</span>
        <select
          aria-label="Phone suggester"
          value={mode}
          onChange={(e) => setMode(e.target.value as SuggesterMode)}
        >
          <option value="tap-slot">Tap a slot, then pick</option>
          <option value="pick-template">Pick a template, then tap a gap</option>
        </select>
      </label>

      <div className="popover__actions">
        <button type="button" onClick={onSave}>Save</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
