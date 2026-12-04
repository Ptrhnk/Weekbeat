import { Maximize2, Minimize2, NotebookPen, Repeat, SlidersHorizontal, TimerReset, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import * as repo from '@/data/repo'
import { add, format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Template } from '@/domain/types'
import { enterConfirms } from '@/ui/common/keys'
import { useContainWheel } from '@/ui/common/useContainWheel'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { Icon } from '@/ui/icons/icons'
import { formatDuration } from '@/ui/palette/TemplateCard'
import { NoteField } from './NoteField'
import { Playbook, PlaybookEditor } from './Playbook'
import { PracticeLog } from '@/ui/practice/PracticeLog'
import { TemplateEditor, type TemplateDraft } from '@/ui/palette/TemplateEditor'
import './instance.css'

export type InstancePopoverProps = {
  instance: Instance
  template: Template
  onClose: () => void
  /** The open routine, so a duration change in the activity settings can be confined to it. */
  routineId?: string
}

/**
 * A placed block's panel. On the desktop a block is moved and resized on the
 * grid itself, so this holds what the grid cannot show: the note, the
 * activity's playbook, and a rail of actions on the right.
 */
export function InstancePopover({ instance, template: stored, onClose, routineId }: InstancePopoverProps) {
  // Activity settings open beside the card; while they do, the card shows the
  // unsaved draft so a colour or icon can be judged before saving.
  const [editingActivity, setEditingActivity] = useState(false)
  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const template: Template = editingActivity && draft ? { ...stored, ...draft } : stored
  const closeActivity = () => { setEditingActivity(false); setDraft(null) }
  const end = add(instance.startMin, instance.durationMin)
  const panelRef = useRef<HTMLDivElement>(null)
  useContainWheel(panelRef)
  const mainRef = useRef<HTMLDivElement>(null)

  const [editingNote, setEditingNote] = useState(false)
  // The larger view: a wide panel where the note and the whole playbook read
  // without scrolling inside a box.
  const [expanded, setExpanded] = useState(false)
  const [editingPlaybook, setEditingPlaybook] = useState(false)
  // A playbook is usually a long paste: edit it in the larger view.
  const editPlaybook = () => { setExpanded(true); setEditingPlaybook(true) }
  const noteLabel = instance.note ? 'Edit note' : 'Add note'
  const panelDrag = usePanelDrag()
  // Two looks. The everyday card floats over a clear week and drags out of the
  // way, so blocks can still be moved while it is open. The larger view and
  // the activity settings are for reading or editing: a centred modal over a
  // blurred week.
  const modal = expanded || editingActivity

  // The floating card leaves the week free to scroll under it. The modal looks
  // hold the week still: a wheel over it scrolls the panel's content instead,
  // so a long playbook reads from wherever the pointer happens to be.
  useEffect(() => {
    if (!modal) return
    function onWheel(event: WheelEvent) {
      // A pinch (ctrlKey) zooms the page; it is not a scroll to redirect.
      if (event.ctrlKey) return
      const target = event.target as Element | null
      if (!target?.closest('[data-week-scroll]') || panelRef.current?.contains(target)) return
      event.preventDefault()
      if (mainRef.current) mainRef.current.scrollTop += event.deltaY
    }
    document.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => document.removeEventListener('wheel', onWheel, { capture: true })
  }, [modal])

  // The backdrop takes no presses (see .modal-backdrop), so click-away and
  // multi-select work the same in both looks. Portalled to <body> so no
  // ancestor's transform or stacking can hold the blur back from the whole app.
  return createPortal(
    <>
    {modal && <div className="modal-backdrop" aria-hidden="true" />}
    <div
      className={`popover popover--instance${modal ? ' popover--centred' : ''}${expanded && !editingActivity ? ' popover--expanded' : ''}${editingActivity ? ' popover--with-settings' : ''}`}
      role="dialog"
      aria-modal={modal || undefined}
      aria-label={`${template.name} options`}
      ref={panelRef}
      onPointerDown={modal ? undefined : panelDrag.onPointerDown}
      onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); onClose() } }}
      style={{ ...(modal ? {} : panelDrag.style), ['--c' as string]: template.color } as CSSProperties}
      data-editable="panel"
    >
      {editingActivity && (
        <div className="panel__settings">
          <TemplateEditor
            template={stored}
            routineId={routineId}
            docked
            onDraftChange={setDraft}
            onClose={closeActivity}
          />
        </div>
      )}
      <div className="panel__main" ref={mainRef}>
        <div className="panel__head">
          {/* The block in miniature: its fill and crescent edge around the icon. */}
          <span className="panel__badge"><Icon name={template.icon} size={24} /></span>
          <div className="panel__head-text">
            {/* Own span so getByText('Brusle') finds an element holding exactly that. */}
            <p className="popover__title"><span>{template.name}</span></p>
            <p className="popover__meta">
              {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)} · {formatDuration(instance.durationMin)}
            </p>
          </div>
        </div>

        <NoteField instance={instance} editing={editingNote} onEditingChange={setEditingNote} />
        {!instance.note && !editingNote && (
          <button type="button" className="panel__note-prompt" onClick={() => setEditingNote(true)}>
            Write a note for this block
          </button>
        )}

        {editingPlaybook ? (
          <PlaybookEditor templateId={template.id} text={template.playbook ?? ''} onDone={() => setEditingPlaybook(false)} />
        ) : template.playbook ? (
          <Playbook
            text={template.playbook}
            onExpand={expanded ? undefined : () => setExpanded(true)}
            onEdit={editPlaybook}
          />
        ) : (
          <button type="button" className="panel__playbook-add" onClick={editPlaybook}>
            <Icon name="book-open" size={15} /> Add a playbook for every {template.name} block
          </button>
        )}

        <PracticeLog template={template} />
      </div>

      <div className="panel__rail" role="toolbar" aria-label="Block actions" aria-orientation="vertical">
        <button type="button" className="rail__btn" aria-label="close" data-tip="Close" onClick={onClose}>
          <X size={18} />
        </button>
        <button
          type="button" className="rail__btn" aria-label={expanded ? 'Smaller view' : 'Larger view'}
          data-tip={expanded ? 'Smaller view' : 'Larger view'} aria-pressed={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <button
          type="button" className="rail__btn" aria-label={noteLabel} data-tip={noteLabel}
          aria-pressed={editingNote} onClick={() => setEditingNote(true)}
        >
          <NotebookPen size={18} />
        </button>
        <button
          type="button" className="rail__btn" aria-label="Repeat every day" data-tip="Repeat every day"
          onClick={() => repo.repeatDaily(instance.id)}
        >
          <Repeat size={18} />
        </button>
        <button
          type="button" className="rail__btn" aria-label="Edit activity" data-tip="Edit activity"
          aria-pressed={editingActivity}
          onClick={() => (editingActivity ? closeActivity() : setEditingActivity(true))}
        >
          <SlidersHorizontal size={18} />
        </button>
        {instance.customDuration && (
          <button
            type="button" className="rail__btn" aria-label="Reset duration" data-tip="Reset to the activity's length"
            onClick={() => repo.resetInstanceDuration(instance.id)}
          >
            <TimerReset size={18} />
          </button>
        )}
        <button
          type="button" className="rail__btn rail__btn--danger" aria-label="Remove" data-tip="Remove block"
          onClick={async () => {
            await repo.deleteInstance(instance.id)
            onClose()
          }}
        >
          <Trash2 size={18} />
        </button>
      </div>
    </div>
    </>,
    document.body,
  )
}
