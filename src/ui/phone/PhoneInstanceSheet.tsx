import { useState, type CSSProperties } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { add, format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Template } from '@/domain/types'
import { Icon } from '@/ui/icons/icons'
import { NoteField } from '@/ui/instance/NoteField'
import { Playbook } from '@/ui/instance/Playbook'
import { PracticeLog } from '@/ui/practice/PracticeLog'
import { formatDuration } from '@/ui/palette/TemplateCard'
import './phone.css'

export type PhoneInstanceSheetProps = {
  instance: Instance
  template: Template
  onClose: () => void
  /** Switch the editor to this instance's template. */
  onEditTemplate?: () => void
}

/**
 * A placed block's sheet on the phone. The phone is for looking at the week,
 * not arranging it, so nothing here moves or resizes the block. The note,
 * playbook and practice log come in the desktop panel's order and look.
 */
export function PhoneInstanceSheet({ instance, template, onClose, onEditTemplate }: PhoneInstanceSheetProps) {
  const [editingNote, setEditingNote] = useState(false)
  const end = add(instance.startMin, instance.durationMin)

  return (
    <div
      className="sheet instance-sheet"
      role="dialog"
      aria-label={`${template.name} options`}
      style={{ ['--c' as string]: template.color } as CSSProperties}
      data-editable="panel"
    >
      <div className="instance-sheet__head">
        <span className="panel__badge"><Icon name={template.icon} size={22} /></span>
        <div className="panel__head-text">
          {/* Own span so getByText('Brusle') finds an element holding exactly that. */}
          <p className="instance-sheet__title"><span>{template.name}</span></p>
          <p className="instance-sheet__meta">
            {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)} · {formatDuration(instance.durationMin)}
          </p>
        </div>
        <button type="button" className="instance-sheet__close" aria-label="close" onClick={onClose}>×</button>
      </div>

      <NoteField instance={instance} editing={editingNote} onEditingChange={setEditingNote} />
      {!instance.note && !editingNote && (
        <button type="button" className="panel__note-prompt" onClick={() => setEditingNote(true)}>
          Write a note for this session
        </button>
      )}

      {template.playbook && <Playbook text={template.playbook} templateId={template.id} />}
      <PracticeLog template={template} readOnly />

      <div className="instance-sheet__actions">
        <button type="button" onClick={() => void record('Repeat every day', () => repo.repeatDaily(instance.id))}>
          Repeat every day
        </button>
        <button type="button" onClick={() => onEditTemplate?.()}>
          Edit activity
        </button>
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
