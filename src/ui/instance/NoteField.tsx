import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import type { Instance } from '@/domain/types'
import './instance.css'

/** A markdown link "[Playbook](https://…)" or a bare web address. Only
 *  http(s) targets become links, so nothing else can be smuggled into an href. */
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>]+)/g
/** Sentence punctuation right after a bare URL belongs to the sentence. */
const TRAILING_RE = /[.,;:!?)\]]+$/

function linked(line: string) {
  const parts: ReactNode[] = []
  let at = 0
  for (const m of line.matchAll(LINK_RE)) {
    parts.push(line.slice(at, m.index))
    if (m[1] !== undefined) {
      parts.push(<a key={m.index} href={m[2]} target="_blank" rel="noreferrer">{m[1]}</a>)
    } else {
      const tail = TRAILING_RE.exec(m[3]!)?.[0] ?? ''
      const url = m[3]!.slice(0, m[3]!.length - tail.length)
      parts.push(<a key={m.index} href={url} target="_blank" rel="noreferrer">{url}</a>, tail)
    }
    at = m.index + m[0].length
  }
  parts.push(line.slice(at))
  return parts
}

/** A note as plain text, one row per line, with web links clickable. Markdown
 *  links show their label; nothing else from markdown is rendered. */
export function NoteText({ text }: { text: string }) {
  return (
    <div className="note__text" data-no-drag>
      {text.split('\n').map((line, i) => (
        <p className="note__line" key={i}>{line === '' ? '\u00a0' : linked(line)}</p>
      ))}
    </div>
  )
}

type NoteFieldProps = {
  instance: Instance
  /** Set by a parent that owns the edit button (the desktop panel's rail).
   *  Left out, the field shows its own Add/Edit note button. */
  editing?: boolean
  onEditingChange?: (editing: boolean) => void
  /** Added to whichever root it renders, so a panel can name it for motion. */
  className?: string
}

/**
 * A block's note in the instance popover and phone sheet: read view with links,
 * or a textarea with Save and Discard while editing.
 */
export function NoteField({ instance, editing: controlled, onEditingChange, className }: NoteFieldProps) {
  const cls = (base: string) => (className ? `${base} ${className}` : base)
  const [own, setOwn] = useState(false)
  const editing = controlled ?? own
  const setEditing = (next: boolean) => (onEditingChange ? onEditingChange(next) : setOwn(next))
  const [draft, setDraft] = useState(instance.note ?? '')
  // Edit started from outside: begin from the stored note, as the own button does.
  const [wasEditing, setWasEditing] = useState(editing)
  if (editing !== wasEditing) {
    setWasEditing(editing)
    if (editing) setDraft(instance.note ?? '')
  }
  // Unsaved text, if any. Closing the panel (click outside, ×) without pressing
  // Save or Discard still saves it: losing a long paste is worse than keeping
  // an edit the user forgot to confirm.
  const pending = useRef<string | null>(null)

  useEffect(() => () => {
    const text = pending.current
    if (text !== null) void record('Edit note', () => repo.setInstanceNote(instance.id, text))
  }, [instance.id])

  function save() {
    void record('Edit note', () => repo.setInstanceNote(instance.id, draft))
    pending.current = null
    setEditing(false)
  }

  function discard() {
    pending.current = null
    setDraft(instance.note ?? '')
    setEditing(false)
  }

  // Blur does nothing on purpose: leaving edit mode on blur shrinks the panel
  // under the pointer, and the × or Remove that caused the blur misses.
  if (editing) {
    return (
      <div className={cls('note')}>
        <textarea
          className="note__input"
          aria-label="Note"
          autoFocus
          rows={5}
          // Browsers focus a textarea with the caret at the start; a pasted
          // link belongs after what is already there.
          onFocus={(e) => { const end = e.target.value.length; e.target.setSelectionRange(end, end) }}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); pending.current = e.target.value }}
        />
        <div className="note__buttons">
          <button type="button" className="note__edit" aria-label="Discard note changes" onClick={discard}>Discard</button>
          <button type="button" className="note__edit" aria-label="Save note" onClick={save}>Save</button>
        </div>
      </div>
    )
  }

  if (controlled !== undefined) {
    if (!instance.note) return null
    // The note is its own edit button: a click opens it, except on a link, or
    // at the end of selecting text to copy.
    return (
      <div
        className={cls('note note--editable')}
        onClick={(e) => {
          if ((e.target as Element).closest('a')) return
          if (window.getSelection()?.toString()) return
          setEditing(true)
        }}
      >
        <NoteText text={instance.note} />
      </div>
    )
  }

  return (
    <div className={cls('note')}>
      {instance.note && <NoteText text={instance.note} />}
      <button
        type="button"
        className="note__edit"
        onClick={() => { setDraft(instance.note ?? ''); setEditing(true) }}
      >
        {instance.note ? 'Edit note' : 'Add note'}
      </button>
    </div>
  )
}
