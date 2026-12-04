// Lucide dropped brand marks in v1; Tabler still carries them, as it does for
// the other glyphs Lucide lacks.
import { IconBrandGithub } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import type { SyncState } from '@/app/useSync'
import './sync.css'

export type SignInDialogProps = {
  state: SyncState
  onClose: () => void
}

/**
 * Sign-in, out of the routine bar and into its own modal. The bar is a single
 * row shared with the routine controls; every provider added to it costs width
 * that is not there, and the providers are the part expected to grow.
 */
export function SignInDialog({ state, onClose }: SignInDialogProps) {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function withBusy(run: () => Promise<{ error: string | null }>, sent?: string) {
    if (busy) return
    setBusy(true)
    setMsg(null)
    const { error } = await run()
    setBusy(false)
    if (error) setMsg({ text: error, error: true })
    else if (sent) setMsg({ text: sent, error: false })
    // A provider redirect leaves the page, so there is nothing to report on
    // success — the browser is already on its way.
  }

  return (
    <div className="modal-overlay" onPointerDown={onClose}>
      <div
        className="popover popover--modal signin"
        role="dialog"
        aria-label="Sign in to sync"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="popover__close" aria-label="close" data-tip="Close" onClick={onClose}>×</button>

        <p className="popover__title">Sign in to sync</p>
        <p className="popover__meta">
          Your week is saved on this device either way. Signing in keeps it the
          same across your phone and laptop.
        </p>

        {/* Providers first, and GitHub before the magic link: it is one click,
            sends no email, and so never meets the email rate limit. */}
        <div className="signin__providers">
          <button
            type="button"
            className="signin__provider"
            disabled={busy}
            onClick={() => void withBusy(() => state.signInWithGithub())}
          >
            <IconBrandGithub size={16} /> Continue with GitHub
          </button>
        </div>

        <div className="signin__or"><span>or</span></div>

        <form
          className="signin__email"
          onSubmit={(event) => {
            event.preventDefault()
            void withBusy(() => state.signIn(email), 'Check your email for the link.')
          }}
        >
          <input
            aria-label="email"
            type="email"
            required
            placeholder="you@email.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Email me a link'}
          </button>
        </form>

        {msg && (
          <p className={`signin__msg${msg.error ? ' signin__msg--err' : ''}`} role="status">
            {msg.text}
          </p>
        )}
      </div>
    </div>
  )
}
