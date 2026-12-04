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
    // GitHub supplies avatar_url, Google picture; neither is guaranteed, so the
    // initial stands in rather than leaving a hole.
    const meta = state.session.user.user_metadata as { avatar_url?: string; picture?: string } | undefined
    const avatar = meta?.avatar_url ?? meta?.picture ?? null

    return (
      <div className="sync-control">
        <span className="sync-control__ok" data-tip={`Synced as ${who}`}>
          {avatar
            ? <img className="sync-control__avatar" src={avatar} alt="" width={20} height={20} />
            : <span className="sync-control__avatar sync-control__avatar--none" aria-hidden>
                {who.charAt(0).toUpperCase()}
              </span>}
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
