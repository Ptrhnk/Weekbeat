import { useLiveQuery } from 'dexie-react-hooks'
import { Bold, Check, ChevronDown, Heading, Italic, Link, List, ListOrdered, Search, Sparkles, Table, Timer } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type Ref, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import { record } from '@/data/history'
import * as repo from '@/data/repo'
import { pickColors } from '@/domain/library'
import type { PropagationMode } from '@/domain/propagation'
import { SLOT, add, format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Min, type Template, type Weekday } from '@/domain/types'
import { enterConfirms } from '@/ui/common/keys'
import { useContainWheel } from '@/ui/common/useContainWheel'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { applyMarkdown, type MarkdownAction } from '@/ui/common/markdownEdit'
import { ICON_CATEGORIES, Icon, defaultIcon, searchIcons, suggestIcon, suggestIcons } from '@/ui/icons/icons'
import { formatDuration } from './TemplateCard'

export const SWATCHES = [
  '#16A34A', '#10B981', '#14B8A6', '#06B6D4', '#0EA5E9', '#2563EB',
  '#6366F1', '#7C3AED', '#9333EA', '#D946EF', '#EC4899', '#F43F5E',
  '#DC2626', '#F97316', '#F59E0B', '#EAB308', '#84CC16', '#B388FF',
  '#F87171', '#38BDF8', '#34D399',
]

/** Common durations as a quick switch: 0.5h, 1h, 1.5h, 2h, 3h. */
const DURATION_PRESETS = [30, 60, 90, 120, 180]

function Swatches({ value, onPick, dots }: { value: string; onPick: (color: string) => void; dots?: boolean }) {
  return (
    <div className={`editor__swatches${dots ? ' editor__swatches--dots' : ''}`}>
      {SWATCHES.map((swatch) => (
        <button
          key={swatch}
          type="button"
          aria-label={`colour ${swatch}`}
          aria-pressed={value === swatch}
          className={`editor__swatch${value === swatch ? ' editor__swatch--on' : ''}`}
          style={{ background: swatch }}
          onClick={() => onPick(swatch)}
        />
      ))}
    </div>
  )
}

export function DurationPicker({ value, onChange }: { value: number; onChange: (min: number) => void }) {
  const isPreset = DURATION_PRESETS.includes(value)
  const [showFine, setShowFine] = useState(false)
  // A non-preset value is inherently custom, so its ±30m stepper is always shown.
  const fineVisible = showFine || !isPreset

  return (
    <div className="duration-picker">
      <div className="duration-presets" role="group" aria-label="Duration">
        {DURATION_PRESETS.map((min) => (
          <button
            key={min}
            type="button"
            aria-pressed={value === min}
            className={`duration-preset${value === min ? ' duration-preset--on' : ''}`}
            onClick={() => onChange(min)}
          >
            {formatDuration(min)}
          </button>
        ))}
        {/* Reveals the fine ±30m stepper for a bespoke length; stays lit while active. */}
        <button
          type="button"
          aria-pressed={fineVisible}
          className={`duration-preset${fineVisible ? ' duration-preset--on' : ''}`}
          onClick={() => setShowFine((v) => !v)}
        >
          Custom
        </button>
      </div>
      {fineVisible && (
        <div className="duration-fine">
          <button type="button" aria-label="decrease duration" data-tip="30 min shorter" onClick={() => onChange(Math.max(SLOT, value - SLOT))}>−</button>
          <span>{formatDuration(value)}</span>
          <button type="button" aria-label="increase duration" data-tip="30 min longer" onClick={() => onChange(value + SLOT)}>+</button>
        </div>
      )}
    </div>
  )
}

function IconChoices({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const categories = ICON_CATEGORIES
  // Open on the current icon's category; browsing after that keeps the chosen tab.
  const [category, setCategory] = useState(() => {
    const index = categories.findIndex((c) => c.icons.includes(value))
    return index === -1 ? 0 : index
  })
  const active = categories[category] ?? categories[0]!

  // When the value is set from outside (a name-typed suggestion) to an icon in
  // another category, follow it there.
  useEffect(() => {
    if (active.icons.includes(value)) return
    const index = categories.findIndex((c) => c.icons.includes(value))
    if (index !== -1) setCategory(index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  return (
    <div className="icon-picker">
      <div className="icon-tabs" role="tablist">
        {categories.map((cat, index) => (
          <button
            key={cat.name}
            type="button"
            role="tab"
            data-tip={cat.name}
            aria-label={`category ${cat.name}`}
            aria-selected={index === category}
            className={`icon-tab${index === category ? ' icon-tab--on' : ''}`}
            onClick={() => setCategory(index)}
          >
            <Icon name={cat.tab} size={20} />
          </button>
        ))}
      </div>
      <p className="icon-picker__label" data-testid="icon-category-label">{active.name}</p>
      <div className="icon-grid">
        {active.icons.map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={`icon ${icon}`}
            data-tip={icon.replace(/-/g, ' ')}
            aria-pressed={value === icon}
            className={`icon-grid__icon${value === icon ? ' icon-grid__icon--on' : ''}`}
            onClick={() => onPick(icon)}
          >
            <Icon name={icon} size={22} />
          </button>
        ))}
      </div>
    </div>
  )
}

function IconButtons({ icons, value, onPick }: { icons: string[]; value: string; onPick: (icon: string) => void }) {
  return (
    <>
      {icons.map((icon) => (
        <button
          key={icon}
          type="button"
          aria-label={`icon ${icon}`}
          data-tip={icon.replace(/-/g, ' ')}
          aria-pressed={value === icon}
          className={`icon-grid__icon${value === icon ? ' icon-grid__icon--on' : ''}`}
          onClick={() => onPick(icon)}
        >
          <Icon name={icon} size={20} />
        </button>
      ))}
    </>
  )
}

type LookProps = {
  name: string
  icon: string
  color: string
  onIcon: (icon: string) => void
  onColor: (color: string) => void
}

/** The activity's badge, its icon on its colour as the block shows it. Pressing it opens the look panel. */
export function LookBadge({ icon, color, open, onToggle, ref, className }: {
  icon: string; color: string; open: boolean; onToggle: () => void; ref?: Ref<HTMLButtonElement>; className?: string
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={className ? `look__badge ${className}` : 'look__badge'}
      aria-label="Icon and colour"
      aria-expanded={open}
      aria-haspopup="dialog"
      data-tip="Icon and colour"
      data-look-badge
      style={{ ['--c' as string]: color }}
      onClick={onToggle}
    >
      <Icon name={icon || defaultIcon()} size={26} />
      <span className="look__caret" aria-hidden="true"><ChevronDown size={10} strokeWidth={3} /></span>
    </button>
  )
}

/**
 * Icons suggested by the name, a search, the full set by category, and the
 * colours. Icon and colour are picked once and rarely changed, so they wait
 * behind the badge instead of taking half the editor.
 */
export function LookPanel({ name, icon, color, onIcon, onColor, onClose, anchor }: LookProps & {
  onClose: () => void
  /** The badge it opens from: the panel floats just under it. */
  anchor: RefObject<HTMLElement | null>
}) {
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState<{ top: number; left: number; maxHeight: number } | null>(null)

  // Floats over everything, in <body>, so no panel's overflow clips it and it
  // never adds to a panel's height. Kept under the badge and inside the window.
  useLayoutEffect(() => {
    function measure() {
      const r = anchor.current?.getBoundingClientRect()
      if (!r) return
      const top = r.bottom + 8
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 348))
      setPlace({ top, left, maxHeight: Math.max(160, window.innerHeight - top - 12) })
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [anchor])
  const panelRef = useRef<HTMLDivElement>(null)
  const suggested = suggestIcons(name)
  const results = searchIcons(query)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  // A press outside folds it away; the badge toggles it itself.
  useEffect(() => {
    function onDown(event: PointerEvent) {
      const target = event.target as Element
      if (panelRef.current?.contains(target) || target.closest?.('[data-look-badge]')) return
      closeRef.current()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [])

  return createPortal(
    <div
      ref={panelRef}
      className="look__pop"
      role="dialog"
      aria-label="Icon and colour"
      // Inside the editor as far as click-away goes, though it lives in <body>.
      data-editable="panel"
      style={place ?? { visibility: 'hidden' }}
      // React passes events up through the portal to the editor. Escape folds
      // the picker and stops (App's Escape would close the editor); Enter in the
      // search must not save the activity; a press must not drag the panel.
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onClose() }
        if (e.key === 'Enter') e.stopPropagation()
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {suggested.length > 0 && (
        <>
          <p className="look__sub"><Sparkles size={12} /> Suggested for “{name.trim()}”</p>
          <div className="icon-grid look__icons" role="group" aria-label="Suggested icons">
            <IconButtons icons={suggested} value={icon} onPick={onIcon} />
          </div>
        </>
      )}
      <label className="look__search">
        <Search size={14} />
        <input
          type="search"
          aria-label="Search icons"
          placeholder="Search icons: run, piano, book…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </label>
      {query.trim() ? (
        results.length > 0 ? (
          <div className="icon-grid look__icons"><IconButtons icons={results} value={icon} onPick={onIcon} /></div>
        ) : (
          <p className="look__empty">No icon matches “{query.trim()}”.</p>
        )
      ) : (
        <IconChoices value={icon} onPick={onIcon} />
      )}
      <hr className="look__rule" />
      <Swatches value={color} onPick={onColor} dots />
    </div>,
    document.body,
  )
}

/** Badge and its floating panel together. */
function LookPicker(props: LookProps) {
  const [open, setOpen] = useState(false)
  const badgeRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <LookBadge ref={badgeRef} icon={props.icon} color={props.color} open={open} onToggle={() => setOpen((v) => !v)} />
      {open && <LookPanel {...props} anchor={badgeRef} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * The default length as a pill that opens a short menu: the presets, then a
 * ±30m stepper for anything else. One click more than the chips, a lot less room.
 */
export function DurationMenu({ value, onChange, inline }: {
  value: number
  onChange: (min: number) => void
  /** Plain text inside a sentence ("usually 1h30") instead of a pill. */
  inline?: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function onDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  return (
    <div
      className={`duration-menu${inline ? ' duration-menu--inline' : ''}`}
      ref={rootRef}
      // Escape folds the menu away and stops there, wherever focus is inside:
      // App's Escape would close the whole panel.
      onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }}
    >
      <button
        type="button"
        className="duration-menu__pill"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Default length ${formatDuration(value)}`}
        data-tip="Length of new sessions"
        onClick={() => setOpen((v) => !v)}
      >
        {!inline && <Timer size={14} />} {formatDuration(value)} <ChevronDown size={12} />
      </button>
      {open && (
        <div
          className="duration-menu__list"
          role="menu"
          aria-label="Default length"
        >
          <p className="duration-menu__caption">Default length</p>
          {DURATION_PRESETS.map((min) => (
            <button
              key={min}
              type="button"
              role="menuitemradio"
              aria-checked={value === min}
              className="duration-menu__item"
              onClick={() => { onChange(min); setOpen(false) }}
            >
              {formatDuration(min)}{value === min && <Check size={14} />}
            </button>
          ))}
          <div className="duration-menu__custom">
            Custom
            <span>
              <button type="button" aria-label="decrease duration" onClick={() => onChange(Math.max(SLOT, value - SLOT))}>−</button>
              <output>{formatDuration(value)}</output>
              <button type="button" aria-label="increase duration" onClick={() => onChange(value + SLOT)}>+</button>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

const TOOLBAR: { action: MarkdownAction; label: string; Glyph: typeof Bold }[] = [
  { action: 'heading', label: 'Heading', Glyph: Heading },
  { action: 'bold', label: 'Bold', Glyph: Bold },
  { action: 'italic', label: 'Italic', Glyph: Italic },
  { action: 'bullet', label: 'Bulleted list', Glyph: List },
  { action: 'numbered', label: 'Numbered list', Glyph: ListOrdered },
  { action: 'table', label: 'Table', Glyph: Table },
  { action: 'link', label: 'Link', Glyph: Link },
]

/** The playbook's markdown with a small formatting toolbar over it. */
export function PlaybookField({ value, onChange, hint }: { value: string; onChange: (value: string) => void; hint?: string }) {
  const id = useId()
  const boxRef = useRef<HTMLTextAreaElement>(null)
  function format(action: MarkdownAction) {
    const box = boxRef.current
    if (!box) return
    const edit = applyMarkdown(value, box.selectionStart, box.selectionEnd, action)
    onChange(edit.value)
    // After React writes the new value, put the caret where the edit wants it.
    requestAnimationFrame(() => { box.focus(); box.setSelectionRange(edit.start, edit.end) })
  }
  return (
    <div className="editor__playbook">
      <label className="editor__label" htmlFor={id}>
        Playbook{hint && <span className="editor__label-hint"> · {hint}</span>}
      </label>
      <div className="playbook-field">
        <div className="playbook-field__toolbar" role="toolbar" aria-label="Formatting">
          {TOOLBAR.map(({ action, label, Glyph }, i) => (
            <button
              key={action}
              type="button"
              aria-label={label}
              data-tip={label}
              className={i === 3 || i === 5 ? 'playbook-field__gap' : undefined}
              // Keep the textarea's selection: a press would otherwise move focus first.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => format(action)}
            >
              <Glyph size={15} />
            </button>
          ))}
        </div>
        <textarea
          id={id}
          ref={boxRef}
          rows={10}
          value={value}
          placeholder="Paste guidance from Claude: levels, steps, links…"
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  )
}

export type TemplateEditorProps = {
  template: Template
  /** The open routine, so a duration change can be confined to it. */
  routineId?: string
  onClose: () => void
  /** Inside a block's panel, beside its card: no floating, no drag, no
   *  click-away of its own (the panel owns those), and no close button. */
  docked?: boolean
  /** Every draft change, so the card beside a docked editor can preview it. */
  onDraftChange?: (draft: TemplateDraft) => void
}

export type TemplateDraft = Pick<Template, 'name' | 'icon' | 'color' | 'playbook' | 'defaultDurationMin'>

type TemplatePatch = Parameters<typeof repo.updateTemplate>[1]
/** Sessions picked one by one in the duration prompt (see `changeTemplateDuration`). */
type Picks = { include?: string[]; exclude?: string[] }

/**
 * An activity's edit draft. Nothing touches the database until save(): picking
 * a colour to see how it looks, or trying an icon on, is not a decision, and an
 * activity is shared by every routine that places it, so an accidental edit is
 * felt everywhere. Discard therefore has something to discard.
 */
export function useTemplateDraft(template: Template, onDone: () => void) {
  const [name, setName] = useState(template.name)
  const [icon, setIcon] = useState(template.icon)
  const [color, setColor] = useState(template.color)
  const [duration, setDuration] = useState(template.defaultDurationMin)
  const [playbook, setPlaybook] = useState(template.playbook ?? '')
  const [prompting, setPrompting] = useState(false)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  // Counts span every routine, because the library is global.
  const placed = useLiveQuery(
    async () => (await db.instances.where('templateId').equals(template.id).toArray())
      .filter((i) => i.deletedAt === null),
    [template.id],
  ) ?? []

  const dirty =
    name.trim() !== template.name ||
    icon !== template.icon ||
    color !== template.color ||
    duration !== template.defaultDurationMin ||
    playbook.trim() !== (template.playbook ?? '')

  /** The activity as it would look saved, for previews beside the editor. */
  const preview: Template = {
    ...template, name: name.trim() || template.name, icon, color, playbook: playbook.trim() || undefined, defaultDurationMin: duration,
  }

  /**
   * Apply the new length. A Save that needed no question brings its other
   * changes along as `patch`, so the whole Save is one undo step.
   */
  async function resize(
    mode: PropagationMode, routineId: string | undefined, picks: Picks | undefined, patch: TemplatePatch | null,
  ) {
    const { clamped } = await record(patch ? 'Edit activity' : 'Change length', async () => {
      if (patch) await repo.updateTemplate(template.id, patch)
      return repo.changeTemplateDuration(template.id, duration, mode, routineId ? { routineId } : undefined, picks)
    })
    if (clamped.length > 0) {
      window.alert(`${clamped.length} session(s) were shortened to fit their day.`)
    }
    setPrompting(false)
    doneRef.current()
  }

  const applyDuration = (mode: PropagationMode, routineId?: string, picks?: Picks) => resize(mode, routineId, picks, null)

  function save() {
    const patch: TemplatePatch = {}
    if (name.trim() !== '' && name.trim() !== template.name) patch.name = name.trim()
    if (icon !== template.icon) patch.icon = icon
    if (color !== template.color) patch.color = color
    if (playbook.trim() !== (template.playbook ?? '')) patch.playbook = playbook
    const changed = Object.keys(patch).length > 0

    if (duration !== template.defaultDurationMin) {
      // With no placed block left to resize there is nothing to ask: apply the
      // new default and close. Blocks already at the new length now simply
      // follow it ('all' clears their hand-sized mark and changes no length).
      if (!placed.some((i) => i.durationMin !== duration)) { void resize('all', undefined, undefined, changed ? patch : null); return }
      // The question can take a while, and Keep declines only the length: the
      // rest is saved now, and the length becomes its own step when answered.
      if (changed) void record('Edit activity', () => repo.updateTemplate(template.id, patch))
      setPrompting(true)
      return
    }
    if (changed) void record('Edit activity', () => repo.updateTemplate(template.id, patch))
    doneRef.current()
  }

  return {
    name, setName, icon, setIcon, color, setColor, duration, setDuration, playbook, setPlaybook,
    dirty, preview, placed, prompting, save, applyDuration,
    /** Backing out of the duration prompt declines the duration, nothing else. */
    declineDuration: () => { setPrompting(false); doneRef.current() },
  }
}

export type TemplateDraftState = ReturnType<typeof useTemplateDraft>

/**
 * "X is now 2h": what happens to the blocks already placed. One row per
 * outcome, each saying what changes and where. Opened from a block, that block
 * is asked about on its own (it is the one the user is looking at, and often
 * the one they sized by hand), and the rows are about the others.
 */
export function DurationPrompt({ template, draft, routineId, instance }: {
  template: Template
  draft: TemplateDraftState
  routineId?: string
  /** The block whose panel the activity is edited from. */
  instance?: Instance
}) {
  const { placed, duration } = draft
  const [reach, setReach] = useState<'everywhere' | 'here' | 'keep'>('everywhere')
  const [includeHand, setIncludeHand] = useState(false)
  const [thisOn, setThisOn] = useState(true)
  const routineName = useLiveQuery(
    async () => (routineId ? (await db.routines.get(routineId))?.name : undefined),
    [routineId],
  )

  // A block already at the new length has nothing to change, so it is not counted.
  const changing = placed.filter((i) => i.templateId === template.id && i.durationMin !== duration)
  const thisBlock = instance ? changing.find((i) => i.id === instance.id) : undefined
  const others = changing.filter((i) => i.id !== instance?.id)
  const here = others.filter((i) => i.routineId === routineId)
  // "Only in this routine" is a choice only when other routines place it too.
  const offerHere = !!routineId && here.length > 0 && here.length < others.length

  const handIn = (set: Instance[]) => set.filter((i) => i.customDuration).length
  // With every block sized by hand, resizing can only mean those, not 0 blocks.
  const allByHand = (set: Instance[]) => set.length > 0 && handIn(set) === set.length
  const modeFor = (set: Instance[]): PropagationMode => (includeHand || allByHand(set) ? 'all' : 'unmodified')
  const sizeFor = (set: Instance[]) => (modeFor(set) === 'all' ? set.length : set.length - handIn(set))

  const blocks = (n: number) => `${n} session${n === 1 ? '' : 's'}`
  const rowNote = (set: Instance[]) => (allByHand(set) ? `${blocks(set.length)} · all sized by hand` : blocks(sizeFor(set)))
  const oldLength = formatDuration(template.defaultDurationMin)
  const newLength = formatDuration(duration)
  const inReach = reach === 'here' ? here : reach === 'everywhere' ? others : []
  const handCount = allByHand(inReach) ? 0 : handIn(inReach)
  const resizeCount = sizeFor(inReach) + (thisBlock && thisOn ? 1 : 0)

  const apply = () => {
    const picks = thisBlock ? (thisOn ? { include: [thisBlock.id] } : { exclude: [thisBlock.id] }) : undefined
    if (inReach.length === 0) void draft.applyDuration('none', undefined, picks)
    else void draft.applyDuration(modeFor(inReach), reach === 'here' ? routineId : undefined, picks)
  }

  return (
    <>
      <p className="popover__title">{template.name} is now {newLength}</p>
      <p className="popover__meta">Was {oldLength}.{others.length > 0 && ' What about the sessions already placed?'}</p>
      {thisBlock && (
        <div className="duration-prompt__rows">
          <label className="duration-prompt__row">
            <input type="checkbox" checked={thisOn} onChange={(e) => setThisOn(e.target.checked)} />
            <span>
              <b>This session</b>
              <small>
                {WEEKDAY_LABELS[thisBlock.weekday]} {format(thisBlock.startMin)}–{format(add(thisBlock.startMin, thisBlock.durationMin))}
                {' → '}{format(thisBlock.startMin)}–{format(add(thisBlock.startMin, duration))}
              </small>
            </span>
          </label>
        </div>
      )}
      {others.length > 0 && (
        <div
          className="duration-prompt__rows"
          role="radiogroup"
          aria-label={thisBlock ? 'Other sessions' : 'Placed sessions'}
        >
          <label className="duration-prompt__row">
            <input type="radio" name="duration-reach" checked={reach === 'everywhere'} onChange={() => setReach('everywhere')} />
            <span>
              <b>{thisBlock ? 'Resize the other sessions' : 'Resize all sessions'}</b>
              <small>{offerHere ? `Every routine · ${rowNote(others)}` : rowNote(others)}</small>
            </span>
          </label>
          {offerHere && (
            <label className="duration-prompt__row">
              <input type="radio" name="duration-reach" checked={reach === 'here'} onChange={() => setReach('here')} />
              <span>
                <b>Only in {routineName ?? 'this routine'}</b>
                <small>{rowNote(here)} · other routines keep {oldLength}</small>
              </span>
            </label>
          )}
          <label className="duration-prompt__row">
            <input type="radio" name="duration-reach" checked={reach === 'keep'} onChange={() => setReach('keep')} />
            <span>
              <b>{thisBlock ? 'Keep the others as they are' : 'Keep placed sessions as they are'}</b>
              <small>Only new sessions will be {newLength}</small>
            </span>
          </label>
        </div>
      )}
      {handCount > 0 && (
        <label className="duration-prompt__hand">
          <input type="checkbox" checked={includeHand} onChange={(e) => setIncludeHand(e.target.checked)} />
          Also resize the {blocks(handCount)} you sized by hand
        </label>
      )}
      <div className="popover__actions duration-prompt__actions">
        {/* The name/icon/colour are already written by the time this shows;
            backing out here declines the duration change, nothing else. */}
        <button type="button" onClick={draft.declineDuration}>Keep {oldLength}</button>
        <button type="button" className="popover__primary" onClick={apply}>
          {resizeCount > 0 ? `Resize ${blocks(resizeCount)}` : 'Save'}
        </button>
      </div>
    </>
  )
}

export function TemplateEditor({ template, routineId, onClose, docked, onDraftChange }: TemplateEditorProps) {
  const draft = useTemplateDraft(template, onClose)
  const { name, setName, icon, setIcon, color, setColor, duration, setDuration, playbook, setPlaybook, dirty, save } = draft
  const draftListener = useRef(onDraftChange)
  draftListener.current = onDraftChange
  useEffect(() => {
    draftListener.current?.({
      name: name.trim() || template.name, icon, color, playbook: playbook.trim() || undefined, defaultDurationMin: duration,
    })
  }, [name, icon, color, playbook, duration, template.name])
  const panelDrag = usePanelDrag()
  const panelRef = useRef<HTMLDivElement>(null)
  useContainWheel(panelRef)

  // Click-away leaves the draft where it was: the panel is one decision, taken
  // with Save. Clicking another card switches the editor to it (its own onClick,
  // hence the [data-editable] escape) and abandons this draft the same way.
  useEffect(() => {
    if (docked) return
    function onDown(event: PointerEvent) {
      const el = event.target as HTMLElement
      if (el.closest('[data-editable]')) return
      onCloseRef.current()
    }
    // Straight away, as in ActivityEditor: the opening press is already over.
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [docked])
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // A press anywhere on the panel that is not the name field blurs it, then
  // starts a panel drag.
  function onPanelPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!(event.target as HTMLElement).closest('input, textarea')) {
      (document.activeElement as HTMLElement | null)?.blur()
    }
    if (!docked) panelDrag.onPointerDown(event)
  }

  if (draft.prompting) {
    return (
      <div
        className={`duration-prompt ${docked ? 'editor--docked' : 'popover'}`}
        role={docked ? 'region' : 'dialog'}
        aria-label={docked ? 'Activity settings' : 'Duration propagation'}
        onPointerDown={docked ? undefined : panelDrag.onPointerDown}
        style={docked ? undefined : panelDrag.style}
        data-editable="panel"
      >
        <DurationPrompt template={template} draft={draft} routineId={routineId} />
      </div>
    )
  }

  return (
    <div
      className={docked ? 'editor--docked' : 'popover popover--editor'}
      role={docked ? 'region' : 'dialog'}
      aria-label={docked ? 'Activity settings' : 'Edit template'}
      onPointerDown={onPanelPointerDown}
      onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); save() } }}
      ref={panelRef}
      style={docked ? undefined : panelDrag.style}
      data-editable="panel"
    >
      {/* Save and Discard both go dead on a clean draft, so the panel needs a
          way out that never does. Docked, the sliders button beside it is that way out. */}
      {docked ? (
        <p className="editor__docked-title">Edit activity</p>
      ) : (
        <button type="button" className="popover__close" aria-label="close" data-tip="Close" onClick={onClose}>×</button>
      )}

      <div className="editor__identity editor__identity--look">
        <LookPicker name={name} icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
        <input
          className="editor__name"
          aria-label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <p className="editor__label">Duration</p>
      <DurationPicker value={duration} onChange={setDuration} />

      {/* Shown on every block of this activity. Pasted from Claude as-is;
          headings, lists and links are formatted where it is shown. */}
      <PlaybookField value={playbook} onChange={setPlaybook} />

      <div className="popover__actions">
        {/* Docked, Discard is also the way back to the card, so it never goes dead. */}
        <button type="button" disabled={!dirty && !docked} onClick={onClose}>Discard</button>
        <button type="button" className="popover__primary" disabled={!dirty} onClick={save}>Save</button>
      </div>
    </div>
  )
}

export function NewTemplateDialog({
  routineId, at, name: initialName = '', onClose,
}: {
  /** When opened from an empty grid slot, place the new activity there on create. */
  routineId?: string
  at?: { weekday: number; startMin: number }
  /** What the suggester was searching for when it found nothing to offer. */
  name?: string
  onClose: () => void
}) {
  const [name, setName] = useState(initialName)
  // No icon until the name suggests one — including a name handed in.
  const [icon, setIcon] = useState(() => (initialName ? suggestIcon(initialName) ?? '' : ''))
  const [iconChosen, setIconChosen] = useState(false)
  // Start on the colour the visible library uses least, so new activities don't
  // all land on the same green. A colour the user picks wins once chosen.
  const [chosenColor, setColor] = useState<string | null>(null)
  const suggestedColor = useLiveQuery(async () => {
    const visible = (await db.templates.toArray()).filter((t) => t.deletedAt === null && !t.archived)
    return pickColors(SWATCHES, visible.map((t) => t.color), 1)[0]!
  }, [])
  const color = chosenColor ?? suggestedColor ?? SWATCHES[0]!
  const [localDuration, setLocalDuration] = useState(60)

  // In the slot flow the sketch (store) owns the duration, so the picker, the
  // Shift+arrow resize, and the created instance all read/write the same value.
  // The palette flow keeps a plain local duration.
  const pending = useUi((s) => s.pendingPlacement)
  const setPendingPlacement = useUi((s) => s.setPendingPlacement)
  const duration = at ? (pending?.durationMin ?? localDuration) : localDuration
  const setDuration = (min: number) => {
    if (!at) { setLocalDuration(min); return }
    const cur = useUi.getState().pendingPlacement
    setPendingPlacement({
      weekday: cur?.weekday ?? at.weekday,
      startMin: cur?.startMin ?? at.startMin,
      durationMin: min,
    })
  }
  // Seed the outline for this slot on mount, clear it on unmount. Seeding here (not
  // only from the click) keeps it alive through React's mount→cleanup→mount cycle.
  useEffect(() => {
    if (!at) return
    setPendingPlacement({ weekday: at.weekday, startMin: at.startMin, durationMin: localDuration })
    return () => setPendingPlacement(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, setPendingPlacement])

  // Until the user picks an icon themselves, every keystroke re-suggests one.
  function onName(value: string) {
    setName(value)
    if (!iconChosen) setIcon(suggestIcon(value) ?? '')
  }

  async function create() {
    if (name.trim() === '') return
    // In the slot flow the sketch owns the final duration (Shift+arrows may have
    // resized it); the template default and the placed instance both take it.
    const target = useUi.getState().pendingPlacement
    const dur = at && target ? target.durationMin : localDuration
    // The activity and its first session are one step: undo takes both.
    const { template, noRoom } = await record('New activity', async () => {
      const template = await repo.createTemplate({
        name: name.trim(),
        icon: icon || defaultIcon(),
        color,
        defaultDurationMin: dur,
      })
      // Opened from an empty slot: drop the freshly-made activity onto wherever the
      // sketch ended up. A slot that can't hold it (day bounds) leaves it in the palette.
      if (!target || !routineId) return { template, noRoom: false }
      try {
        await repo.addInstance({
          routineId,
          templateId: template.id,
          weekday: target.weekday as Weekday,
          startMin: target.startMin as Min,
          durationMin: target.durationMin,
        })
        return { template, noRoom: false }
      } catch {
        // out of bounds — activity created, nothing placed
        return { template, noRoom: true }
      }
    })
    if (noRoom) {
      useUi.getState().showToast(`Created "${template.name}" — no room in that slot`)
      onClose()
      return
    }
    useUi.getState().showToast(`Created "${template.name}"`)
    onClose()
  }

  return (
    // Centred modal: a backdrop that closes on a press outside the dialog. The
    // dialog stops the press so inner clicks never close it.
    <div className="modal-overlay" onPointerDown={onClose}>
      <div
        className="popover popover--modal"
        role="dialog"
        aria-label="New activity"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (enterConfirms(e)) { e.preventDefault(); void create() } }}
      >
        <div className="editor__identity">
          <span className="editor__icon-preview" aria-hidden="true">{icon && <Icon name={icon} size={22} />}</span>
          <input aria-label="Name" placeholder="Name" value={name} onChange={(e) => onName(e.target.value)} autoFocus />
        </div>

        <DurationPicker value={duration} onChange={setDuration} />
        <IconChoices value={icon} onPick={(next) => { setIcon(next); setIconChosen(true) }} />
        <Swatches value={color} onPick={setColor} />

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
