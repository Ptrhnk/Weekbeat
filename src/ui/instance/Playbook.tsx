import { RichText } from '@/ui/common/RichText'

/** The activity's playbook inside a block's panel: same text on every block
 *  of the activity, scrolling on its own so a long one leaves room below. */
export function Playbook({ text }: { text: string }) {
  return (
    <section className="playbook" aria-label="Playbook" data-no-drag>
      <h2 className="playbook__label">Playbook</h2>
      <RichText text={text} className="rich playbook__text" />
    </section>
  )
}
