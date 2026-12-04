import { Pencil } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as repo from '@/data/repo'
import { RichText } from '@/ui/common/RichText'
import { Icon } from '@/ui/icons/icons'

type PlaybookProps = {
  text: string
  /** Desktop panel: a long playbook is cut off with a fade, and a click on it
   *  calls this to open the panel's larger view. Left out (phone sheet, or the
   *  larger view itself), a long playbook scrolls in place. */
  onExpand?: () => void
  /** Shows a pencil by the heading that starts editing in place. */
  onEdit?: () => void
}

/** The activity's playbook inside a block's panel: same text on every block
 *  of the activity. */
export function Playbook({ text, onExpand, onEdit }: PlaybookProps) {
  const body = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)

  // Whether the text runs past its box, so only a cut-off playbook fades and
  // invites a click. Re-checked when the panel resizes.
  useLayoutEffect(() => {
    const el = body.current
    if (!el || !onExpand) { setCut(false); return }
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1)
    check()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [text, onExpand])

  const expand = onExpand && cut ? onExpand : undefined

  return (
    <section className="playbook" aria-label="Playbook" data-no-drag>
      <h2 className="playbook__label">
        <Icon name="book-open" size={15} />Playbook
        {onEdit && (
          <button type="button" className="playbook__edit" aria-label="Edit playbook" data-tip="Edit playbook" onClick={onEdit}>
            <Pencil size={15} />
          </button>
        )}
      </h2>
      {/* Wrapper holds the fade and the link on top of it: the link must sit
          outside the masked body, or it would fade out with the text. */}
      <div className="playbook__frame">
          <div
            ref={body}
            className={['playbook__body', onExpand ? 'playbook__body--clip' : '', expand ? 'playbook__body--cut' : ''].filter(Boolean).join(' ')}
            onClick={(e) => {
              // A link opens itself, and a drag that selected text is not a click.
              if (!expand || (e.target as Element).closest('a')) return
              if (window.getSelection()?.toString()) return
              expand()
            }}
          >
            <RichText text={text} className="rich playbook__text" />
          </div>
          {expand && (
            <button type="button" className="playbook__more" onClick={expand}>Show the whole playbook</button>
          )}
      </div>
    </section>
  )
}

/**
 * The activity's playbook as a textarea, opened from a block's panel. It
 * writes to the activity, so every block of it shows the change.
 */
export function PlaybookEditor({ templateId, text, onDone }: { templateId: string; text: string; onDone: () => void }) {
  const [draft, setDraft] = useState(text)
  // Closing the panel mid-edit still saves, as the note does: losing a long
  // paste is worse than keeping an edit the user forgot to confirm.
  const pending = useRef<string | null>(null)
  useEffect(() => () => {
    if (pending.current !== null) void repo.updateTemplate(templateId, { playbook: pending.current })
  }, [templateId])

  return (
    <section className="playbook" aria-label="Playbook" data-no-drag>
      <h2 className="playbook__label"><Icon name="book-open" size={15} />Playbook</h2>
      <p className="playbook__hint">Shown on every block of this activity. Headings (##), lists (-) and links work.</p>
      <textarea
        className="note__input playbook__input"
        aria-label="Playbook text"
        autoFocus
        rows={14}
        onFocus={(e) => { const end = e.target.value.length; e.target.setSelectionRange(end, end) }}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); pending.current = e.target.value }}
      />
      <div className="note__buttons">
        <button
          type="button" className="note__edit" aria-label="Discard playbook changes"
          onClick={() => { pending.current = null; onDone() }}
        >Discard</button>
        <button
          type="button" className="note__edit" aria-label="Save playbook"
          onClick={() => { pending.current = null; void repo.updateTemplate(templateId, { playbook: draft }); onDone() }}
        >Save</button>
      </div>
    </section>
  )
}
