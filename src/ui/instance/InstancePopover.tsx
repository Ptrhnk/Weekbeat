import * as repo from '@/data/repo'
import { add, format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Template } from '@/domain/types'
import { enterConfirms } from '@/ui/common/keys'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { Icon } from '@/ui/icons/icons'
import { formatDuration } from '@/ui/palette/TemplateCard'
import { NoteField } from './NoteField'
import { Playbook } from './Playbook'
import './instance.css'

export type InstancePopoverProps = {
  instance: Instance
  template: Template
  onClose: () => void
  /** Switch the editor to this instance's template. */
  onEditTemplate?: () => void
}

/**
 * Lightweight info + destructive-action popover for a placed instance. On the
 * desktop an instance is fully editable by dragging (move) and by its resize
 * handles (duration), so this panel holds no move/duration controls — only the
 * read-only header, a duration reset, and remove.
 */
export function InstancePopover({ instance, template, onClose, onEditTemplate }: InstancePopoverProps) {
  const end = add(instance.startMin, instance.durationMin)
  const panelDrag = usePanelDrag()

  return (
    <div
      className="popover popover--instance"
      role="dialog"
      aria-label={`${template.name} options`}
      onPointerDown={panelDrag.onPointerDown}
      onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); onClose() } }}
      style={panelDrag.style}
      data-editable="panel"
    >
      <button type="button" className="popover__close" aria-label="close" onClick={onClose}>×</button>

      {/* Icon and name are separate spans so getByText('Brusle') finds an element
          that owns exactly that text. */}
      {/* Drawn like the block it came from: same fill, same colour edge. */}
      <div className="popover__block" style={{ ['--c' as string]: template.color }}>
        <span className="popover__block-icon"><Icon name={template.icon} size={28} /></span>
        <div className="popover__block-text">
          <p className="popover__title"><span>{template.name}</span></p>
          <p className="popover__meta">
            {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)} · {formatDuration(instance.durationMin)}
          </p>
        </div>
      </div>

      {template.playbook && <Playbook text={template.playbook} />}

      <NoteField instance={instance} />

      <div className="popover__actions">
        <button type="button" onClick={() => repo.repeatDaily(instance.id)}>
          Repeat every day
        </button>
        <button type="button" onClick={() => onEditTemplate?.()}>
          Edit activity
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
          Remove
        </button>
      </div>
    </div>
  )
}
