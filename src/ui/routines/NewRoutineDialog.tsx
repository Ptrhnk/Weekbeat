import { useState } from 'react'
import * as repo from '@/data/repo'
import { MAX_DAY_END, SLOT } from '@/domain/time'
import type { Min } from '@/domain/types'
import { enterConfirms } from '@/ui/common/keys'
import { TimeStepper } from './TimeStepper'
import './routines.css'

/** A centred modal to create a routine, choosing the day's start and end. */
export function NewRoutineDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [dayStart, setDayStart] = useState(480) // 08:00
  const [dayEnd, setDayEnd] = useState(1410)    // 23:30

  async function create() {
    if (name.trim() === '') return
    await repo.createRoutine({ name: name.trim(), dayStart: dayStart as Min, dayEnd: dayEnd as Min })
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
