import { useUi } from '@/app/store'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { dayBounds } from '@/domain/collision'
import { SLOT, add, format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Routine, type Template } from '@/domain/types'
import { Icon } from '@/ui/icons/icons'
import { NoteField } from '@/ui/instance/NoteField'
import { Playbook } from '@/ui/instance/Playbook'
import { PracticeLog } from '@/ui/practice/PracticeLog'
import { formatDuration } from '@/ui/palette/TemplateCard'
import './phone.css'

export type PhoneInstanceSheetProps = {
  routine: Routine
  instance: Instance
  template: Template
  onClose: () => void
  /** Switch the editor to this instance's template. */
  onEditTemplate?: () => void
}

/**
 * The phone's stand-in for dragging. Touch drags fight the page scroll and the
 * resize handles are smaller than a fingertip, so the phone grid is read-only
 * and every placement change is made from here: day, start and duration each
 * step by one slot at a time, plus the same actions the desktop popover offers.
 */
export function PhoneInstanceSheet({
  routine, instance, template, onClose, onEditTemplate,
}: PhoneInstanceSheetProps) {
  const showToast = useUi((s) => s.showToast)
  const bounds = dayBounds(routine, instance.weekday)
  const end = add(instance.startMin, instance.durationMin)

  // Every write can be refused by the day it lands in — a start pushed past the
  // day's end, a duration that no longer fits. The buttons that can be known to
  // be dead ahead of time are disabled below; the rest report back here.
  async function attempt(write: () => Promise<unknown>) {
    try {
      await write()
    } catch {
      showToast('That does not fit inside the day.')
    }
  }

  const nudgeDay = (delta: number) => attempt(() => record('Move', () => repo.moveInstances([instance.id], delta, 0)))
  const nudgeStart = (delta: number) => attempt(() => record('Move', () => repo.moveInstances([instance.id], 0, delta)))
  const nudgeDuration = (delta: number) => attempt(
    () => record('Resize', () => repo.resizeInstance(instance.id, instance.durationMin + delta)),
  )

  return (
    <div
      className="sheet instance-sheet"
      role="dialog"
      aria-label={`${template.name} options`}
      data-editable="panel"
    >
      <div className="instance-sheet__head">
        {/* Icon and name are separate spans so getByText('Brusle') finds an
            element that owns exactly that text. */}
        <p className="instance-sheet__title">
          <span><Icon name={template.icon} size={16} /></span> <span>{template.name}</span>
        </p>
        <button type="button" className="instance-sheet__close" aria-label="close" onClick={onClose}>×</button>
      </div>
      <p className="instance-sheet__meta">
        {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)} · {formatDuration(instance.durationMin)}
      </p>

      {template.playbook && <Playbook text={template.playbook} />}
      <PracticeLog template={template} readOnly />

      <NoteField instance={instance} />

      <div className="instance-sheet__row">
        <span className="instance-sheet__label">Day</span>
        <button
          type="button" className="instance-sheet__step" aria-label="previous day"
          disabled={instance.weekday === 0}
          onClick={() => void nudgeDay(-1)}
        >‹</button>
        <span className="instance-sheet__value">{WEEKDAY_LABELS[instance.weekday]}</span>
        <button
          type="button" className="instance-sheet__step" aria-label="next day"
          disabled={instance.weekday === 6}
          onClick={() => void nudgeDay(1)}
        >›</button>
      </div>

      <div className="instance-sheet__row">
        <span className="instance-sheet__label">Start</span>
        <button
          type="button" className="instance-sheet__step" aria-label="start 30 minutes earlier"
          disabled={instance.startMin - SLOT < bounds.start}
          onClick={() => void nudgeStart(-SLOT)}
        >−30m</button>
        <span className="instance-sheet__value">{format(instance.startMin)}</span>
        <button
          type="button" className="instance-sheet__step" aria-label="start 30 minutes later"
          disabled={end + SLOT > bounds.end}
          onClick={() => void nudgeStart(SLOT)}
        >+30m</button>
      </div>

      <div className="instance-sheet__row">
        <span className="instance-sheet__label">Length</span>
        <button
          type="button" className="instance-sheet__step" aria-label="30 minutes shorter"
          disabled={instance.durationMin <= SLOT}
          onClick={() => void nudgeDuration(-SLOT)}
        >−30m</button>
        <span className="instance-sheet__value">{formatDuration(instance.durationMin)}</span>
        <button
          type="button" className="instance-sheet__step" aria-label="30 minutes longer"
          disabled={end + SLOT > bounds.end}
          onClick={() => void nudgeDuration(SLOT)}
        >+30m</button>
      </div>

      <div className="instance-sheet__actions">
        <button type="button" onClick={() => void record('Repeat every day', () => repo.repeatDaily(instance.id))}>
          Repeat every day
        </button>
        <button type="button" onClick={() => onEditTemplate?.()}>
          Edit activity
        </button>
        {instance.customDuration && (
          <button type="button" onClick={() => void record('Reset length', () => repo.resetInstanceDuration(instance.id))}>
            Reset duration
          </button>
        )}
        <button
          type="button"
          className="instance-sheet__danger"
          onClick={async () => {
            await record('Delete', () => repo.deleteInstance(instance.id))
            onClose()
          }}
        >
          Remove
        </button>
      </div>
    </div>
  )
}
