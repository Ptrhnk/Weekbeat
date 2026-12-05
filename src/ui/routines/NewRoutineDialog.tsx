import { useState } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { SEASON_LABELS, currentSeason, seasonOrder } from '@/domain/season'
import { MAX_DAY_END, SLOT } from '@/domain/time'
import type { Min, Season } from '@/domain/types'
import { enterConfirms } from '@/ui/common/keys'
import { TimeStepper } from './TimeStepper'
import './routines.css'

export type NewRoutineDialogProps = {
  onClose: () => void
  /** Seeds the season picker. Defaults to the season the calendar is in. */
  defaultSeason?: Season
  /** Runs after the routine exists, before the dialog closes. */
  onCreated?: () => void | Promise<void>
}

/** A centred modal to create a routine, choosing its season and day bounds. */
export function NewRoutineDialog({ onClose, defaultSeason, onCreated }: NewRoutineDialogProps) {
  const [name, setName] = useState('')
  const [dayStart, setDayStart] = useState(540) // 09:00
  const [dayEnd, setDayEnd] = useState(1470)    // 00:30, past midnight
  const [season, setSeason] = useState<Season>(defaultSeason ?? currentSeason())

  async function create() {
    if (name.trim() === '') return
    await record('New routine', () => repo.createRoutine({
      name: name.trim(), dayStart: dayStart as Min, dayEnd: dayEnd as Min, season,
    }))
    await onCreated?.()
    onClose()
  }

  return (
    <div className="modal-overlay" onPointerDown={onClose}>
      <div
        className="popover popover--modal"
        role="dialog"
        aria-label="New routine"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); void create() } }}
      >
        <label className="editor__field">
          <span>Name</span>
          <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>

        <div className="editor__field">
          <span>Season</span>
          <div className="settings__toggle" role="group" aria-label="Season">
            {seasonOrder().map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={season === value}
                className={`settings__toggle-btn${season === value ? ' settings__toggle-btn--on' : ''}`}
                onClick={() => setSeason(value)}
              >
                {SEASON_LABELS[value]}
              </button>
            ))}
          </div>
        </div>

        <div className="settings__grid">
          <label>
            <span>Day starts</span>
            <TimeStepper label="Day starts" value={dayStart} min={0} max={dayEnd - SLOT} onChange={setDayStart} />
          </label>
          <label>
            <span>Day ends</span>
            <TimeStepper label="Day ends" value={dayEnd} min={dayStart + SLOT} max={MAX_DAY_END} onChange={setDayEnd} />
          </label>
        </div>

        <div className="popover__actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="button" disabled={name.trim() === ''} onClick={create}>
            Create
          </button>
        </div>
      </div>
    </div>
  )
}
