import { useEffect, useSyncExternalStore } from 'react'
import { useUi } from '@/app/store'
import { getState, subscribe } from '@/data/history'
import './toast.css'

const DISMISS_AFTER_MS = 3200
/** An offer to undo is only useful if it outlasts the surprise that prompted it. */
const DISMISS_ACTIONABLE_AFTER_MS = 7000

/**
 * A single transient hint at the bottom of the screen. Keyed on the toast id so
 * re-showing the same message restarts the timer instead of letting the first
 * one's timeout cut the second one short.
 */
export function Toast() {
  const toast = useUi((s) => s.toast)
  const dismissToast = useUi((s) => s.dismissToast)
  const updateReady = useUi((s) => s.updateReady)
  const setUpdateReady = useUi((s) => s.setUpdateReady)
  const id = toast?.id
  const actionable = toast?.action !== undefined
  const stepId = toast?.action?.stepId
  const latestStep = useSyncExternalStore(subscribe, () => getState().topId)

  // Offering to undo a step that is no longer the latest would undo something else.
  useEffect(() => {
    if (stepId !== undefined && stepId !== latestStep) dismissToast()
  }, [stepId, latestStep, dismissToast])

  useEffect(() => {
    if (id === undefined) return
    const timer = setTimeout(dismissToast, actionable ? DISMISS_ACTIONABLE_AFTER_MS : DISMISS_AFTER_MS)
    return () => clearTimeout(timer)
  }, [id, actionable, dismissToast])

  // A waiting deploy is offered whenever nothing else is being said, and has no
  // timer: it stays until Refresh, or until a tap puts it off for this visit.
  if (!toast && updateReady) {
    return (
      <div className="toast" role="status" onClick={() => setUpdateReady(null)}>
        New version available
        <button
          type="button"
          className="toast__action"
          onClick={(event) => {
            event.stopPropagation()
            updateReady()
          }}
        >
          Refresh
        </button>
      </div>
    )
  }

  if (!toast) return null

  return (
    <div className="toast" role="status" onClick={dismissToast}>
      {toast.message}
      {toast.action && (
        <button
          type="button"
          className="toast__action"
          onClick={(event) => {
            event.stopPropagation()
            void toast.action!.run()
            dismissToast()
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  )
}
