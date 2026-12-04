import { useLayoutEffect, useRef, useState } from 'react'
import { RichText } from '@/ui/common/RichText'
import { Icon } from '@/ui/icons/icons'

type PlaybookProps = {
  text: string
  /** Desktop panel: a long playbook is cut off with a fade, and a click on it
   *  calls this to open the panel's larger view. Left out (phone sheet, or the
   *  larger view itself), a long playbook scrolls in place. */
  onExpand?: () => void
}

/** The activity's playbook inside a block's panel: same text on every block
 *  of the activity. */
export function Playbook({ text, onExpand }: PlaybookProps) {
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
      <h2 className="playbook__label"><Icon name="book-open" size={15} />Playbook</h2>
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
    </section>
  )
}
