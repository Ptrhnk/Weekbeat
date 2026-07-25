import { useEffect } from 'react'
import { useUi } from '@/app/store'
import './toast.css'

const DISMISS_AFTER_MS = 3200

/**
 * A single transient hint at the bottom of the screen. Keyed on the toast id so
 * re-showing the same message restarts the timer instead of letting the first
 * one's timeout cut the second one short.
 */
export function Toast() {
  const toast = useUi((s) => s.toast)
  const dismissToast = useUi((s) => s.dismissToast)
  const id = toast?.id

  useEffect(() => {
    if (id === undefined) return
    const timer = setTimeout(dismissToast, DISMISS_AFTER_MS)
    return () => clearTimeout(timer)
  }, [id, dismissToast])

  if (!toast) return null

  return (
    <div className="toast" role="status" onClick={dismissToast}>
      {toast.message}
    </div>
  )
}
