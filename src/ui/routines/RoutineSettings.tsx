import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { SHADES, SHADE_KEY, applyShade, isShade, type Shade } from '@/app/shade'
import { usePersistentChoice } from '@/app/usePersistentChoice'
import { usePhoneLayout } from '@/app/useMediaQuery'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { routineFileName } from '@/data/routineFile'
import { SEASON_LABELS, routineSeason, seasonOrder } from '@/domain/season'
import { MAX_DAY_END, SLOT } from '@/domain/time'
import { type Min, type Routine, type Season, type SuggesterMode } from '@/domain/types'
import { enterConfirms } from '@/ui/common/keys'
import { useContainWheel } from '@/ui/common/useContainWheel'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { SharingRow } from './SharingRow'
import { TimeStepper } from './TimeStepper'
import './routines.css'

export type RoutineSettingsProps = {
  routine: Routine
  zebra: boolean
  onZebraChange: (value: boolean) => void
  /** Delete is offered only when another routine can take over as active. */
  canDelete: boolean
  onClose: () => void
  onDelete: () => void
  /** Opens the create dialog. Lived in the bar until the bar was thinned out. */
  onNew: () => void
}

/** Autosaving routine settings: every control writes immediately; the panel closes
 *  on its × or a click away. */
export function RoutineSettings({ routine, canDelete, zebra, onZebraChange, onClose, onDelete, onNew }: RoutineSettingsProps) {
  const [name, setName] = useState(routine.name)
  const [dayStart, setDayStart] = useState<number>(routine.dayStart)
  const [dayEnd, setDayEnd] = useState<number>(routine.dayEnd)
  const [mode, setMode] = useState<SuggesterMode>(routine.suggesterMode)
  const [season, setSeasonState] = useState<Season>(routineSeason(routine))
  const [tab, setTab] = useState<'routine' | 'sharing' | 'appearance'>('routine')
  const [shade, setShadeState] = usePersistentChoice<Shade>(SHADE_KEY, 'navy', isShade)
  const setShade = (next: Shade) => { setShadeState(next); applyShade(next) }
  const phone = usePhoneLayout()
  const panelDrag = usePanelDrag()
  const panelRef = useRef<HTMLDivElement>(null)
  useContainWheel(panelRef)

  function saveName() {
    if (name !== routine.name) void record('Rename routine', () => repo.updateRoutine(routine.id, { name }))
  }
  function setStart(value: number) { setDayStart(value); void record('Change day hours', () => repo.updateRoutine(routine.id, { dayStart: value as Min })) }
  function setEnd(value: number) { setDayEnd(value); void record('Change day hours', () => repo.updateRoutine(routine.id, { dayEnd: value as Min })) }
  function setSuggester(value: SuggesterMode) { setMode(value); void record('Change suggester', () => repo.updateRoutine(routine.id, { suggesterMode: value })) }
  function setSeason(value: Season) { setSeasonState(value); void record('Change season', () => repo.updateRoutine(routine.id, { season: value })) }

  // Click away closes the panel; a flush of the name guards against the field
  // unmounting before its own blur runs.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    function onDown(event: PointerEvent) {
      if ((event.target as HTMLElement).closest('[data-editable]')) return
      saveName()
      closeRef.current()
    }
    const id = setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', onDown) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])

  function download(text: string, type: string, filename: string) {
    const url = URL.createObjectURL(new Blob([text], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  async function exportIcs() {
    download(await repo.routineIcs(routine.id), 'text/calendar', `${routine.name || 'routine'}.ics`)
  }

  // The .ics is for subscribing to; this is the one that can come back — it
  // carries the activities and the day bounds, which calendar events cannot.
  async function exportJson() {
    const file = await repo.exportRoutineFile(routine.id)
    download(JSON.stringify(file, null, 2), 'application/json', routineFileName(routine.name))
  }

  function onPanelPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!(event.target as HTMLElement).closest('input, textarea, select')) {
      (document.activeElement as HTMLElement | null)?.blur()
    }
    panelDrag.onPointerDown(event)
  }

  return (
    <div
      className="popover popover--editor"
      role="dialog"
      aria-label="Routine settings"
      onPointerDown={onPanelPointerDown}
      onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); saveName(); onClose() } }}
      ref={panelRef}
      style={panelDrag.style}
      data-editable="panel"
    >
      <button type="button" className="popover__close" aria-label="close" data-tip="Close" onClick={() => { saveName(); onClose() }}>×</button>

      <div className="settings__tabs" role="tablist" aria-label="Routine settings">
        {(['routine', 'sharing', 'appearance'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`settings-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`settings-panel-${value}`}
            className={`settings__tab${tab === value ? ' settings__tab--on' : ''}`}
            onClick={() => setTab(value)}
          >
            {value === 'routine' ? 'Routine' : value === 'sharing' ? 'Sharing' : 'Appearance'}
          </button>
        ))}
      </div>

      {tab === 'appearance' ? (
        <div role="tabpanel" id="settings-panel-appearance" aria-labelledby="settings-tab-appearance">
          {/* This device only: a look to try for a while, not part of the routine. */}
          <div className="editor__field">
            <span>App shade</span>
            <div className="shade-options" role="group" aria-label="App shade">
              {SHADES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={shade === option.value}
                  className={`shade-option${shade === option.value ? ' shade-option--on' : ''}`}
                  onClick={() => setShade(option.value)}
                >
                  <i className="shade-option__swatch" style={{ background: option.swatch }} />
                  <span className="shade-option__text">
                    <b>{option.label}</b>
                    <small>{option.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : tab === 'routine' ? (
        <div role="tabpanel" id="settings-panel-routine" aria-labelledby="settings-tab-routine">
          <label className="editor__field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} />
          </label>

          <div className="settings__grid">
            <label>
              <span>Day starts</span>
              <TimeStepper label="Day starts" value={dayStart} min={0} max={dayEnd - SLOT} onChange={setStart} />
            </label>
            <label>
              <span>Day ends</span>
              <TimeStepper label="Day ends" value={dayEnd} min={dayStart + SLOT} max={MAX_DAY_END} onChange={setEnd} />
            </label>
          </div>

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

          <div className="editor__field">
            <span>Hour bands</span>
            <div className="settings__toggle" role="group" aria-label="Hour bands">
              <button
                type="button"
                aria-pressed={zebra}
                className={`settings__toggle-btn${zebra ? ' settings__toggle-btn--on' : ''}`}
                onClick={() => onZebraChange(true)}
              >
                Banded
              </button>
              <button
                type="button"
                aria-pressed={!zebra}
                className={`settings__toggle-btn${!zebra ? ' settings__toggle-btn--on' : ''}`}
                onClick={() => onZebraChange(false)}
              >
                Plain
              </button>
            </div>
          </div>

          {/* Only meaningful where the suggester runs, so it stays off the
              desktop panel. */}
          {phone && (
            <label className="editor__field">
              <span>Phone suggester</span>
              <select aria-label="Phone suggester" value={mode} onChange={(e) => setSuggester(e.target.value as SuggesterMode)}>
                <option value="tap-slot">Tap a slot, then pick</option>
                <option value="pick-template">Pick a template, then tap a gap</option>
              </select>
            </label>
          )}

          <div className="popover__actions">
            <button type="button" onClick={() => { saveName(); onNew() }}>New routine</button>
            <button
              type="button"
              onClick={async () => {
                const name = window.prompt('Name for the copy', `${routine.name} copy`)
                if (name) await record('Duplicate routine', () => repo.duplicateRoutine(routine.id, name))
                onClose()
              }}
            >
              Duplicate
            </button>
            <button type="button" onClick={exportJson}>Export</button>
            <button type="button" onClick={exportIcs}>Export .ics</button>
            {canDelete && (
              <button type="button" className="popover__danger" onClick={onDelete}>
                Delete routine
              </button>
            )}
          </div>
        </div>
      ) : (
        <div role="tabpanel" id="settings-panel-sharing" aria-labelledby="settings-tab-sharing">
          <SharingRow routine={routine} />
        </div>
      )}
    </div>
  )
}
