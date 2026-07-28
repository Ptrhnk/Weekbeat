import { useEffect, useState } from 'react'
import * as repo from '@/data/repo'
import { MODIFIER_LABEL } from '@/ui/common/useModifierKey'
import './about.css'

export type AboutDialogProps = {
  onClose: () => void
}

/** "28 Jul 2026, 00:41" — a full stamp; the modal has room the bar did not. */
export function buildStamp(iso: string = __BUILD_TIME__): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return 'dev build'
  return at.toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/** The shortcuts are otherwise undiscoverable — nothing in the grid advertises
 *  them, and this is the one screen a user opens out of curiosity. */
const SHORTCUTS: [string, string][] = [
  ['Drag an activity onto the week', 'Place it'],
  [`Alt-drag a block`, 'Duplicate instead of move'],
  [`${MODIFIER_LABEL}-click an empty slot`, 'New activity there'],
  [`${MODIFIER_LABEL}-click blocks`, 'Add to the selection'],
  ['Shift-click a block', 'Select the range'],
  ['Drag over empty space', 'Lasso-select'],
  ['Arrows', 'Move the selection ±30 min / ±1 day'],
  [`${MODIFIER_LABEL}+D`, 'Copy the selection to the next day'],
  ['Backspace / Delete', 'Remove the selection'],
  [`${MODIFIER_LABEL}+Z / ${MODIFIER_LABEL}+Shift+Z`, 'Undo / redo'],
  ['Esc', 'Close a panel, drop the selection'],
]

/** Logo, what the app is, which build you are looking at, and how to drive it. */
export function AboutDialog({ onClose }: AboutDialogProps) {
  const [counts, setCounts] = useState<{ routines: number; activities: number } | null>(null)
  useEffect(() => { void repo.countLocalData().then(setCounts) }, [])

  return (
    <div className="modal-overlay" onPointerDown={onClose}>
      <div
        className="popover popover--modal about"
        role="dialog"
        aria-label="About Weekbeat"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="about__head">
          <img className="about__logo" src="/logo.svg" alt="" width={44} height={44} />
          <div>
            <h2 className="about__name">Weekbeat</h2>
            <p className="about__tagline">Build a week worth repeating.</p>
          </div>
        </div>

        <p className="about__blurb">
          A planner for the week you live over and over, not a calendar of one-off
          events. Everything is kept on this device; signing in syncs it across the
          ones you use.
        </p>

        <dl className="about__facts">
          <dt>Build</dt>
          <dd>
            <span title={new Date(__BUILD_TIME__).toISOString()}>{buildStamp()}</span>
            {' · '}
            <code>{__BUILD_COMMIT__}</code>
          </dd>
          <dt>Your data</dt>
          <dd>
            {counts
              ? `${counts.routines} routine${counts.routines === 1 ? '' : 's'} · ${counts.activities} activit${counts.activities === 1 ? 'y' : 'ies'}`
              : '…'}
          </dd>
        </dl>

        <h3 className="about__subhead">Shortcuts</h3>
        <dl className="about__keys">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={keys}>
              <dt>{keys}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>

        <div className="popover__actions">
          <button type="button" onClick={onClose} autoFocus>Close</button>
        </div>
      </div>
    </div>
  )
}
