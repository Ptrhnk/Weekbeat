import { X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { Template } from '@/domain/types'
import { useContainWheel } from '@/ui/common/useContainWheel'
import { Icon } from '@/ui/icons/icons'
import { Playbook } from '@/ui/instance/Playbook'
import '@/ui/instance/instance.css'
import { formatDuration } from './TemplateCard'
import { TemplateEditor, type TemplateDraft } from './TemplateEditor'

type ActivityEditorProps = {
  template: Template
  /** The open routine, so a duration change can be confined to it. */
  routineId?: string
  onClose: () => void
}

/**
 * Editing an activity from the list, on the desktop. Same modal as a block's
 * panel with its settings open: settings on the left, and on the right a
 * sample of how every block of this activity will look, following the draft.
 * A sample, not a real block, so it carries no time and no note.
 */
export function ActivityEditor({ template: stored, routineId, onClose }: ActivityEditorProps) {
  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const template: Template = draft ? { ...stored, ...draft } : stored
  const panelRef = useRef<HTMLDivElement>(null)
  useContainWheel(panelRef)

  // Click-away closes without saving, as the floating editor did. A press on
  // another activity card ([data-editable]) is left alone: its own click
  // switches the editor to it.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    function onDown(event: PointerEvent) {
      if ((event.target as Element).closest('[data-editable]')) return
      closeRef.current()
    }
    // Listen straight away. The editor opens on a click, so the press that
    // opened it is already over. Deferring with setTimeout, as the panels used
    // to, lost a quick click-away whenever the busy page ran the timer late.
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [])

  return createPortal(
    <>
      {/* The backdrop is App's ModalBackdrop, which fades in and out. */}
      <div
        ref={panelRef}
        className="popover popover--instance popover--centred popover--with-settings vt-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${stored.name}`}
        style={{ ['--c' as string]: template.color } as CSSProperties}
        data-editable="panel"
      >
        <div className="panel__settings">
          <TemplateEditor template={stored} routineId={routineId} docked onDraftChange={setDraft} onClose={onClose} />
        </div>
        <section className="panel__main" aria-label="Preview">
          <p className="panel__preview-label">Every session of this activity</p>
          <div className="panel__head">
            <span className="panel__badge vt-badge"><Icon name={template.icon} size={24} /></span>
            <div className="panel__head-text">
              <p className="popover__title"><span className="vt-name">{template.name}</span></p>
              <p className="popover__meta vt-meta">Usually {formatDuration(template.defaultDurationMin)}</p>
            </div>
          </div>
          {template.playbook
            ? <Playbook text={template.playbook} />
            : <p className="panel__preview-empty">No playbook yet. Paste one on the left and it shows on every session.</p>}
        </section>
        <div className="panel__rail vt-rail" role="toolbar" aria-label="Activity actions" aria-orientation="vertical">
          <button type="button" className="rail__btn" aria-label="close" data-tip="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
      </div>
    </>,
    document.body,
  )
}
