import { useEffect, useState } from 'react'
import * as repo from '@/data/repo'
import { MODIFIER_LABEL } from '@/ui/common/useModifierKey'
import { useInstallPrompt } from '@/ui/common/useInstallPrompt'
import './about.css'

export type AboutDialogProps = {
  onClose: () => void
  /** Which tab opens first — the shortcuts are reachable directly. */
  tab?: AboutTab
}

export type AboutTab = 'about' | 'shortcuts'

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
  ['Alt-drag a session', 'Duplicate instead of move'],
  ['Click an empty slot', 'Suggest what usually goes there'],
  [`${MODIFIER_LABEL}-click an empty slot`, 'New activity there'],
  [`${MODIFIER_LABEL}-click sessions`, 'Add to the selection'],
  ['Shift-click a session', 'Select the range'],
  ['Drag over empty space', 'Lasso-select'],
  ['Arrows', 'Move the selection ±30 min / ±1 day'],
  [`${MODIFIER_LABEL}+D`, 'Copy the selection to the next day'],
  ['Backspace / Delete', 'Remove the selection'],
  [`${MODIFIER_LABEL}+Z / ${MODIFIER_LABEL}+Shift+Z`, 'Undo / redo'],
  ['Esc', 'Close a panel, drop the selection'],
]

/** Logo, what the app is, which build you are looking at — and, on its own tab,
 *  how to drive it. */
export function AboutDialog({ onClose, tab: initialTab = 'about' }: AboutDialogProps) {
  const [tab, setTab] = useState<AboutTab>(initialTab)
  const [counts, setCounts] = useState<{ routines: number; activities: number } | null>(null)
  const install = useInstallPrompt()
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

        <div className="settings__tabs" role="tablist" aria-label="About">
          {(['about', 'shortcuts'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`about-tab-${value}`}
              aria-selected={tab === value}
              aria-controls={`about-panel-${value}`}
              className={`settings__tab${tab === value ? ' settings__tab--on' : ''}`}
              onClick={() => setTab(value)}
            >
              {value === 'about' ? 'About' : 'Shortcuts'}
            </button>
          ))}
        </div>

        {tab === 'about' ? (
          <div role="tabpanel" id="about-panel-about" aria-labelledby="about-tab-about">
            <p className="about__blurb">
              A planner for the week you live over and over, not a calendar of one-off
              events. Everything is kept on this device; signing in syncs it across the
              ones you use.
            </p>

            <dl className="about__facts">
              <dt>Build</dt>
              <dd>
                <span data-tip={new Date(__BUILD_TIME__).toISOString()}>{buildStamp()}</span>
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

            {/* Installing is what turns this from a tab into an app icon that
                opens offline; nothing else in the UI mentions it. */}
            {install.kind === 'available' && (
              <button type="button" className="about__install" onClick={() => void install.install()}>
                Install Weekbeat
              </button>
            )}
            {install.kind === 'manual' && (
              <p className="about__hint">
                To install: tap Share, then <strong>Add to Home Screen</strong>.
              </p>
            )}
            {/* No prompt is not the same as no install. Safari and Firefox never
                offer one, and Chrome withholds it for an app it already has
                installed — which is exactly when someone goes looking. */}
            {install.kind === 'none' && (
              <p className="about__hint">
                Install from your browser — the install icon in the address bar, or its
                menu. Browsers hide it once the app is installed.
              </p>
            )}
            {install.kind === 'installed' && <p className="about__hint">Installed on this device.</p>}
          </div>
        ) : (
          <div role="tabpanel" id="about-panel-shortcuts" aria-labelledby="about-tab-shortcuts">
            <dl className="about__keys">
              {SHORTCUTS.map(([keys, what]) => (
                <div key={keys}>
                  <dt>{keys}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        <div className="popover__actions">
          <button type="button" onClick={onClose} autoFocus>Close</button>
        </div>
      </div>
    </div>
  )
}
