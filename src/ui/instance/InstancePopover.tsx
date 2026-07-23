import * as repo from '@/data/repo'
import { SLOT, add, format } from '@/domain/time'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Template, type Weekday } from '@/domain/types'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { formatDuration } from '@/ui/palette/TemplateCard'
import './instance.css'

export type InstancePopoverProps = {
  instance: Instance
  template: Template
  onClose: () => void
}

export function InstancePopover({ instance, template, onClose }: InstancePopoverProps) {
  const end = add(instance.startMin, instance.durationMin)
  const panelDrag = usePanelDrag()

  async function nudge(delta: number) {
    try {
      await repo.resizeInstance(instance.id, Math.max(SLOT, instance.durationMin + delta))
    } catch {
      // Rejected by the day's bounds; leave the instance as it was.
    }
  }

  async function move(weekday: Weekday, startMin: Min) {
    try {
      await repo.moveInstance(instance.id, weekday, startMin)
    } catch {
      // Rejected by the day's bounds, or because the instance itself is pinned.
    }
  }

  return (
    <div
      className="popover"
      role="dialog"
      aria-label={`${template.name} options`}
      onPointerDown={panelDrag.onPointerDown}
      style={panelDrag.style}
    >
      {/* Icon and name are separate spans, matching TemplateCard and
          InstanceBlock: as bare siblings in one <p> they render as three text
          nodes, and getByText('Brusle') would find no element owning that text. */}
      <p className="popover__title"><span>{template.icon}</span> <span>{template.name}</span></p>
      <p className="popover__meta">
        {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)}
      </p>

      <div className="popover__row">
        <button type="button" onClick={() => nudge(-SLOT)}>−30m</button>
        <span>{formatDuration(instance.durationMin)}</span>
        <button type="button" onClick={() => nudge(SLOT)}>+30m</button>
      </div>

      {/* The only way to move an instance on the phone, where there is no drag. */}
      <div className="popover__row">
        <label htmlFor="popover-day">Day</label>
        <select
          id="popover-day"
          value={instance.weekday}
          onChange={(event) => move(Number(event.target.value) as Weekday, instance.startMin)}
        >
          {WEEKDAYS.map((day) => (
            <option key={day} value={day}>{WEEKDAY_LABELS[day]}</option>
          ))}
        </select>
        <button type="button" onClick={() => move(instance.weekday, add(instance.startMin, -SLOT))}>
          Earlier
        </button>
        <button type="button" onClick={() => move(instance.weekday, add(instance.startMin, SLOT))}>
          Later
        </button>
      </div>

      <div className="popover__actions">
        <button type="button" onClick={() => repo.setPinned(instance.id, !instance.pinned)}>
          {instance.pinned ? 'Unpin' : 'Pin'}
        </button>
        {instance.customDuration && (
          <button type="button" onClick={() => repo.resetInstanceDuration(instance.id)}>
            Reset duration
          </button>
        )}
        <button
          type="button"
          className="popover__danger"
          onClick={async () => {
            await repo.deleteInstance(instance.id)
            onClose()
          }}
        >
          Delete
        </button>
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
