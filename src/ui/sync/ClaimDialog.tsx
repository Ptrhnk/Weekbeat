import { useState } from 'react'
import type { PendingClaim } from '@/app/useSync'
import './sync.css'

export type ClaimDialogProps = {
  claim: PendingClaim
  /** True keeps the local work and syncs it up; false discards it first. */
  onResolve: (keep: boolean) => void | Promise<void>
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Asked once, when an account signs in on a device that already holds work.
 *
 * Signing out empties the store, so anything here was made without an account —
 * and pushing it uninvited is how one person's week ends up in the next
 * person's library. No dismissing this: syncing is held until it is answered,
 * and both answers are a decision.
 */
export function ClaimDialog({ claim, onResolve }: ClaimDialogProps) {
  // Both answers fetch the account's library before the planner appears, which
  // takes a moment; without this the dialog looks unresponsive and is pressable
  // twice.
  const [busy, setBusy] = useState(false)
  async function answer(keep: boolean) {
    if (busy) return
    setBusy(true)
    try { await onResolve(keep) } finally { setBusy(false) }
  }

  const parts = [
    claim.routines > 0 ? count(claim.routines, 'routine', 'routines') : null,
    claim.activities > 0 ? count(claim.activities, 'activity', 'activities') : null,
  ].filter(Boolean)

  return (
    <div className="modal-overlay">
      <div className="popover popover--modal claim" role="dialog" aria-label="Local work found">
        <p className="popover__title">This device has {parts.join(' and ')}</p>
        <p className="popover__meta">
          Made before you signed in. Add it to your account, or leave it behind
          and use what your account already has. Activities your account already
          has under the same name are reused rather than duplicated.
        </p>

        <div className="claim__actions">
          <button type="button" className="claim__keep" disabled={busy} onClick={() => void answer(true)}>
            {busy ? 'Working…' : 'Add to my account'}
          </button>
          <button type="button" className="claim__discard" disabled={busy} onClick={() => void answer(false)}>
            Don't add it
          </button>
        </div>

        <p className="claim__note">
          Either way your account keeps everything already in it. Not adding
          discards only this device's copy, which was never saved anywhere else.
        </p>
      </div>
    </div>
  )
}
