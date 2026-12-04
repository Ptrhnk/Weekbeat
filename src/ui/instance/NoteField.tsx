import { useEffect, useRef, useState } from 'react'
import * as repo from '@/data/repo'
import type { Instance } from '@/domain/types'
import './instance.css'

const URL_RE = /(https?:\/\/[^\s<>]+)/g
/** Sentence punctuation right after a URL belongs to the sentence, not the link. */
const TRAILING_RE = /[.,;:!?)\]]+$/

/** A note as plain text, with every URL clickable. No markdown: what Claude
 *  wrote shows exactly as pasted. */
export function NoteText({ text }: { text: string }) {
  return (
    <p className="note__text" data-no-drag>
      {text.split(URL_RE).map((part, i) => {
        if (i % 2 === 0) return part
        const tail = TRAILING_RE.exec(part)?.[0] ?? ''
        const url = part.slice(0, part.length - tail.length)
        return (
          <span key={i}>
            <a href={url} target="_blank" rel="noreferrer">{url}</a>{tail}
          </span>
        )
      })}
    </p>
  )
}

/**
 * A block's note in the instance popover and phone sheet: read view with links,
 * or a textarea with Save and Discard while editing.
 */
export function NoteField({ instance }: { instance: Instance }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(instance.note ?? '')
  // Unsaved text, if any. Closing the panel (click outside, ×) without pressing
  // Save or Discard still saves it: losing a long paste is worse than keeping
  // an edit the user forgot to confirm.
  const pending = useRef<string | null>(null)

  useEffect(() => () => {
    if (pending.current !== null) void repo.setInstanceNote(instance.id, pending.current)
  }, [instance.id])

  function save() {
    void repo.setInstanceNote(instance.id, draft)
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
      <div className="note">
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

  return (
    <div className="note">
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
