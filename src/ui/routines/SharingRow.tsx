import { Check, Copy, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { functionsBaseUrl } from '@/data/supabase'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import './routines.css'

export type SharingRowProps = { routine: Routine }

type Link = { key: string; label: string; hint: string; url: string }

function linksFor(base: string, token: string): Link[] {
  return [
    {
      key: 'ics',
      label: 'Calendar feed',
      hint: 'Subscribe in iOS Settings → Calendar → Add Subscribed Calendar.',
      url: `${base}/ics/${token}`,
    },
    {
      key: 'now',
      label: 'Now feed',
      hint: 'What the Scriptable widget reads.',
      url: `${base}/now/${token}`,
    },
  ]
}

/**
 * The routine's public links, keyed by its `publicToken`. Read-only endpoints —
 * anyone holding a link can see that routine's week, which is what makes the
 * rotate button the revoke.
 */
export function SharingRow({ routine }: SharingRowProps) {
  const [token, setToken] = useState(routine.publicToken)
  const [copied, setCopied] = useState<string | null>(null)

  // A routine switched underneath the panel must not keep showing the old token.
  useEffect(() => setToken(routine.publicToken), [routine.publicToken])

  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), 1600)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy(link: Link) {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(link.key)
    } catch {
      // Clipboard is permission-gated and unavailable over plain http on some
      // browsers; leaving the field selectable is the fallback.
      setCopied(null)
    }
  }

  async function rotate() {
    if (!window.confirm('Rotate the links? Anything already subscribed to this routine stops working.')) return
    setToken(await repo.rotatePublicToken(routine.id))
  }

  return (
    <div className="editor__field">
      <span>Sharing</span>

      {functionsBaseUrl === null ? (
        <p className="sharing__note">
          Set <code>VITE_SUPABASE_URL</code> to publish this routine's calendar and widget feeds.
        </p>
      ) : (
        linksFor(functionsBaseUrl, token).map((link) => (
          <div className="sharing__link" key={link.key}>
            <label className="sharing__label" htmlFor={`share-${link.key}`}>{link.label}</label>
            <div className="sharing__row">
              <input
                id={`share-${link.key}`}
                className="sharing__url"
                readOnly
                value={link.url}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                aria-label={`copy ${link.label} link`}
                onClick={() => void copy(link)}
              >
                {copied === link.key ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
            <p className="sharing__note">{link.hint}</p>
          </div>
        ))
      )}

      <button type="button" className="sharing__rotate" onClick={() => void rotate()}>
        <RefreshCw size={13} /> Rotate links
      </button>
    </div>
  )
}
