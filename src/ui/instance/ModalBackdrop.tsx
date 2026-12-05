import { createPortal } from 'react-dom'

/**
 * The dim behind a centred panel. Always mounted, so turning it on or off
 * fades it (instance.css) instead of popping. It is not named for view
 * transitions: it fades live under a reshape, on the panel's timing.
 * Portalled to <body> so no ancestor's transform or stacking can hold the
 * blur back from the whole app.
 */
export function ModalBackdrop({ on }: { on: boolean }) {
  return createPortal(
    <div className={on ? 'modal-backdrop modal-backdrop--on' : 'modal-backdrop'} aria-hidden="true" />,
    document.body,
  )
}
