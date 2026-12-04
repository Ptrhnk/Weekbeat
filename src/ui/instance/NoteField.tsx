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
 * or a textarea once editing starts, until the panel closes.
 */
export function NoteField({ instance }: { instance: Instance }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(instance.note ?? '')
  // The panel unmounts on a click outside or ×, often before the textarea's blur
  // reaches React. Saving on unmount too means typed text is never lost.
  const pending = useRef<string | null>(null)

  useEffect(() => () => {
    if (pending.current !== null) void repo.setInstanceNote(instance.id, pending.current)
  }, [instance.id])

  // Blur saves but stays in edit mode. Swapping back to the shorter read view
  // would shrink the centred panel under the pointer, so the × or Remove the
  // user was pressing (which caused the blur) moves away and the click misses.
  function save() {
    if (pending.current !== null) void repo.setInstanceNote(instance.id, pending.current)
    pending.current = null
  }

  if (editing) {
    return (
      <textarea
        className="note__input"
        aria-label="Note"
        autoFocus
        rows={5}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); pending.current = e.target.value }}
        onBlur={save}
      />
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
