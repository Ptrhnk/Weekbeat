import { useEffect, useState } from 'react'

/** True on Apple platforms, where the create modifier is ⌘ rather than Ctrl. */
export const IS_APPLE =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)

/** What to call the modifier in UI copy. */
export const MODIFIER_LABEL = IS_APPLE ? '⌘' : 'Ctrl'

/** Whether an event was fired with the create modifier held. */
export function hasModifier(event: { metaKey: boolean; ctrlKey: boolean }): boolean {
  return event.metaKey || event.ctrlKey
}

/**
 * Live Cmd/Ctrl state. The grid changes its cursor and hover affordance the
 * moment the key goes down, so it must track the key itself rather than waiting
 * for the next mouse event to carry a modifier flag.
 *
 * Blur and visibility resets matter: holding ⌘ while tabbing away means the
 * keyup lands in another window, and without the reset the grid would come back
 * still believing the key is down.
 */
export function useModifierKey(): boolean {
  const [held, setHeld] = useState(false)

  useEffect(() => {
    const sync = (event: KeyboardEvent) => setHeld(hasModifier(event))
    const clear = () => setHeld(false)

    window.addEventListener('keydown', sync)
    window.addEventListener('keyup', sync)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    return () => {
      window.removeEventListener('keydown', sync)
      window.removeEventListener('keyup', sync)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
    }
  }, [])

  return held
}
