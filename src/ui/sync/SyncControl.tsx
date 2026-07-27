import { useState } from 'react'
import type { SyncState } from '@/app/useSync'
import { SignInDialog } from './SignInDialog'
import './sync.css'

/**
 * Sync status in the routine bar: who is signed in, or the way in. The sign-in
 * form itself lives in a modal — the bar has one row to spare and the list of
 * providers is the part that grows.
 *
 * Renders nothing when sync isn't configured (a local-only build).
 */
export function SyncControl({ state }: { state: SyncState }) {
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!state.configured) return null

  if (state.session) {
    // Naming the account matters on a shared machine: "Synced" alone does not
    // say whose library you are about to edit.
    const who = state.session.user.email ?? 'Signed in'
    return (
      <div className="sync-control">
        <span className="sync-control__ok" title={`Synced as ${who}`}>
          <span className="sync-control__dot" aria-hidden>●</span>
          <span className="sync-control__who">{who}</span>
        </span>
        <button
          type="button"
          onClick={async () => {
            // Signing out clears the device, so it pushes first and stops here
            // if that push failed rather than discarding unsynced work.
            const { error: failed } = await state.signOut()
            setError(failed)
          }}
        >
          Sign out
        </button>
        {error && <span className="sync-control__msg sync-control__msg--err">{error}</span>}
      </div>
    )
  }

  return (
    <>
      <button type="button" className="sync-control__signin" onClick={() => setSigningIn(true)}>
        Sign in to sync
      </button>
      {signingIn && <SignInDialog state={state} onClose={() => setSigningIn(false)} />}
    </>
  )
}
