import { Maximize2, Minimize2, Repeat, SlidersHorizontal, TimerReset, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useUi } from '@/app/store'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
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
import { fadeNextClose, morphLook } from '@/ui/motion/panelMorph'
import { noteOrigins } from '@/ui/motion/useBoardGlide'
import {
  DurationMenu, DurationPrompt, LookBadge, LookPanel, PlaybookField, useTemplateDraft,
} from '@/ui/palette/TemplateEditor'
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
export function InstancePopover({ instance, template, onClose, routineId }: InstancePopoverProps) {
  const [editingActivity, setEditingActivity] = useState(false)
  const end = add(instance.startMin, instance.durationMin)
  const when = `${WEEKDAY_LABELS[instance.weekday]} ${format(instance.startMin)}–${format(end)}`
  const panelRef = useRef<HTMLDivElement>(null)
  useContainWheel(panelRef)
  const mainRef = useRef<HTMLDivElement>(null)

  const [editingNote, setEditingNote] = useState(false)
  // The larger view: a wide panel where the note and the whole playbook read
  // without scrolling inside a box.
  const [expanded, setExpanded] = useState(false)
  const [editingPlaybook, setEditingPlaybook] = useState(false)
  // A playbook is usually a long paste: edit it in the larger view.
  const editPlaybook = () => morphLook(() => { setExpanded(true); setEditingPlaybook(true) })
  const panelDrag = usePanelDrag()
  // Two looks. The everyday card floats over a clear week and drags out of the
  // way, so blocks can still be moved while it is open. The larger view and
  // the activity settings are for reading or editing: a centred modal over a
  // blurred week.
  const modal = expanded || editingActivity

  // Tells App to switch the block shortcuts off while the week is hidden.
  useEffect(() => {
    useUi.getState().setPanelModal(modal)
    return () => useUi.getState().setPanelModal(false)
  }, [modal])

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

  /** The block's own content: its note, the activity's playbook, the practice log. */
  function cardBody(shown: Template, editingTheActivity: boolean) {
    return (
      <>
        <NoteField className="vt-note" instance={instance} editing={editingNote} onEditingChange={setEditingNote} />
        {!instance.note && !editingNote && (
          <button type="button" className="panel__note-prompt" onClick={() => setEditingNote(true)}>
            Write a note for this session
          </button>
        )}

        {/* While the activity is edited, its playbook is edited on the left and
            only previewed here. */}
        {editingPlaybook && !editingTheActivity ? (
          <PlaybookEditor templateId={shown.id} text={shown.playbook ?? ''} onDone={() => setEditingPlaybook(false)} />
        ) : shown.playbook ? (
          <Playbook
            text={shown.playbook}
            onExpand={expanded || editingTheActivity ? undefined : () => morphLook(() => setExpanded(true))}
            onEdit={editingTheActivity ? undefined : editPlaybook}
            // The preview shows unsaved text, so its boxes stay read-only.
            templateId={editingTheActivity ? undefined : shown.id}
          />
        ) : editingTheActivity ? null : (
          <button type="button" className="panel__playbook-add" onClick={editPlaybook}>
            <Icon name="book-open" size={15} /> Add a playbook for every {shown.name} session
          </button>
        )}

        <PracticeLog template={shown} />
      </>
    )
  }

  const rail = (
    <div className="panel__rail vt-rail" role="toolbar" aria-label="Session actions" aria-orientation="vertical">
      <button type="button" className="rail__btn" aria-label="close" data-tip="Close" onClick={onClose}>
        <X size={18} />
      </button>
      <button
        type="button" className="rail__btn" aria-label={expanded ? 'Smaller view' : 'Larger view'}
        data-tip={expanded ? 'Smaller view' : 'Larger view'} aria-pressed={expanded}
        onClick={() => morphLook(() => setExpanded(!expanded))}
      >
        {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
      </button>
      <button
        type="button" className="rail__btn" aria-label="Repeat every day" data-tip="Repeat every day"
        onClick={() => {
          // The new days' blocks glide out of this one.
          noteOrigins([instance.id])
          void record('Repeat every day', () => repo.repeatDaily(instance.id))
        }}
      >
        <Repeat size={18} />
      </button>
      <button
        type="button" className="rail__btn" aria-label="Edit activity" data-tip="Edit activity"
        aria-pressed={editingActivity}
        onClick={() => morphLook(() => setEditingActivity(!editingActivity))}
      >
        <SlidersHorizontal size={18} />
      </button>
      {instance.customDuration && (
        <button
          type="button" className="rail__btn" aria-label="Reset duration" data-tip="Reset to the activity's length"
          onClick={() => void record('Reset length', () => repo.resetInstanceDuration(instance.id))}
        >
          <TimerReset size={18} />
        </button>
      )}
      <button
        type="button" className="rail__btn rail__btn--danger" aria-label="Remove" data-tip="Remove session"
        onClick={async () => {
          await record('Delete', () => repo.deleteInstance(instance.id))
          // The block is leaving the board, so there is nothing to shrink into.
          fadeNextClose()
          onClose()
        }}
      >
        <Trash2 size={18} />
      </button>
    </div>
  )

  // The centred look's backdrop is App's ModalBackdrop, always mounted so it
  // fades. It takes no presses, so click-away and multi-select work the same
  // in both looks. Portalled to <body> so no ancestor's transform or stacking
  // can clip the panel.
  return createPortal(
    <>
    {editingActivity ? (
      <ActivityEditing
        template={template}
        instance={instance}
        routineId={routineId}
        when={when}
        panelRef={panelRef}
        mainRef={mainRef}
        onDone={() => morphLook(() => setEditingActivity(false))}
        cardBody={(shown) => cardBody(shown, true)}
        rail={rail}
      />
    ) : (
      <div
        className={`popover popover--instance vt-panel${modal ? ' popover--centred' : ''}${expanded ? ' popover--expanded' : ''}`}
        role="dialog"
        aria-modal={modal || undefined}
        aria-label={`${template.name} options`}
        ref={panelRef}
        onPointerDown={modal ? undefined : panelDrag.onPointerDown}
        onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); onClose() } }}
        style={{ ...(modal ? {} : panelDrag.style), ['--c' as string]: template.color } as CSSProperties}
        data-editable="panel"
      >
        <div className="panel__main" ref={mainRef}>
          <div className="panel__head">
            {/* The block in miniature: its fill and crescent edge around the icon. */}
            <span className="panel__badge vt-badge"><Icon name={template.icon} size={24} /></span>
            <div className="panel__head-text">
              {/* Own span so getByText('Brusle') finds an element holding exactly that. */}
              <p className="popover__title"><span className="vt-name">{template.name}</span></p>
              <p className="popover__meta vt-meta">{when} · {formatDuration(instance.durationMin)}</p>
            </div>
          </div>
          {cardBody(template, false)}
        </div>
        {rail}
      </div>
    )}
    </>,
    document.body,
  )
}

/**
 * The block's panel while its activity is edited. One header across the panel
 * holds the activity's look, name and default length, with Save. Below, the
 * playbook editor on the left, and the block's own card on the right, which
 * previews the unsaved draft and keeps its note editable.
 */
function ActivityEditing({ template, instance, routineId, when, panelRef, mainRef, onDone, cardBody, rail }: {
  template: Template
  instance: Instance
  routineId?: string
  when: string
  panelRef: RefObject<HTMLDivElement | null>
  mainRef: RefObject<HTMLDivElement | null>
  onDone: () => void
  cardBody: (shown: Template) => ReactNode
  rail: ReactNode
}) {
  const draft = useTemplateDraft(template, onDone)
  const [lookOpen, setLookOpen] = useState(false)
  const badgeRef = useRef<HTMLButtonElement>(null)
  const shown = draft.preview

  return (
    <div
      className="popover popover--instance popover--centred popover--with-settings popover--editing vt-panel"
      role="dialog"
      aria-modal
      aria-label={`${template.name} options`}
      ref={panelRef}
      onKeyDown={(e) => { if (enterConfirms(e) && !draft.prompting) { e.preventDefault(); draft.save() } }}
      style={{ ['--c' as string]: shown.color } as CSSProperties}
      data-editable="panel"
    >
      <div className="panel__column">
        <header className="panel__header">
          <LookBadge ref={badgeRef} className="vt-badge" icon={shown.icon} color={shown.color} open={lookOpen} onToggle={() => setLookOpen((v) => !v)} />
          <div className="panel__head-text">
            <input
              className="panel__name vt-name"
              aria-label="Name"
              value={draft.name}
              onChange={(e) => draft.setName(e.target.value)}
            />
            {/* The header is the activity's, shared by every block, so its
                length is the usual one. The block's own time sits over the
                card on the right. */}
            <div className="popover__meta panel__activity-meta">
              Activity · usually{' '}
              {draft.prompting
                ? formatDuration(draft.duration)
                : <DurationMenu inline value={draft.duration} onChange={draft.setDuration} />}
            </div>
          </div>
          {!draft.prompting && (
            <div className="panel__header-actions">
              {/* Never dead: it is also the way back to the card. */}
              <button type="button" onClick={onDone}>Discard</button>
              <button type="button" className="popover__primary" disabled={!draft.dirty} onClick={draft.save}>Save</button>
            </div>
          )}
        </header>
        {lookOpen && (
          <LookPanel
            name={draft.name}
            icon={draft.icon}
            color={draft.color}
            onIcon={draft.setIcon}
            onColor={draft.setColor}
            anchor={badgeRef}
            onClose={() => setLookOpen(false)}
          />
        )}

        <div className="panel__body">
          <section className="panel__activity" aria-label="Activity settings">
            {draft.prompting ? (
              <div className="duration-prompt">
                <DurationPrompt template={template} draft={draft} routineId={routineId} instance={instance} />
              </div>
            ) : (
              <PlaybookField value={draft.playbook} onChange={draft.setPlaybook} hint={`every ${shown.name} session`} />
            )}
          </section>
          <div className="panel__main" ref={mainRef}>
            <p className="editor__label">This session<span className="editor__label-hint"> · {when}</span></p>
            {cardBody(shown)}
          </div>
        </div>
      </div>
      {rail}
    </div>
  )
}
