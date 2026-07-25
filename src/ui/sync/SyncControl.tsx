import { useState } from 'react'
import type { SyncState } from '@/app/useSync'
import './sync.css'

/** Magic-link sign-in / status for opt-in Supabase sync. Renders nothing when
 *  sync isn't configured (local-only build). */
export function SyncControl({ state }: { state: SyncState }) {
  const [email, setEmail] = useState('')
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)

  if (!state.configured) return null

  if (state.session) {
    return (
      <div className="sync-control">
        <span className="sync-control__ok" title={state.session.user.email ?? ''}>● Synced</span>
        <button type="button" onClick={() => void state.signOut()}>Sign out</button>
      </div>
    )
  }

  if (!open) {
    return (
      <button type="button" className="sync-control__signin" onClick={() => setOpen(true)}>
        Sign in to sync
      </button>
    )
  }

  return (
    <form
      className="sync-control"
      onSubmit={async (e) => {
        e.preventDefault()
        const { error } = await state.signIn(email)
        setMsg(error ? { text: error, error: true } : { text: 'Check your email for the link.', error: false })
      }}
    >
      <input
        aria-label="email"
        type="email"
        required
        placeholder="you@email.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button type="submit">Send link</button>
      {msg && <span className={`sync-control__msg${msg.error ? ' sync-control__msg--err' : ''}`}>{msg.text}</span>}
    </form>
  )
}
