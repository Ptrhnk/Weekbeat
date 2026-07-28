import { useEffect, useState } from 'react'

/** Chromium's install event. Not in lib.dom — it is not a standard. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallState =
  /** Already running from the home screen / app window. */
  | { kind: 'installed' }
  /** Chromium offered a prompt; call `install` to show it. */
  | { kind: 'available'; install: () => Promise<void> }
  /** iOS Safari never fires the event; the user has to do it by hand. */
  | { kind: 'manual' }
  /** No prompt, no reason to explain one — a desktop browser that will not install. */
  | { kind: 'none' }

const standalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches === true ||
  // iOS Safari's own flag, which predates display-mode.
  (navigator as { standalone?: boolean }).standalone === true

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS 13+ reports as a Mac; the touch points give it away.
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/**
 * Whether this page can be installed, and how.
 *
 * `beforeinstallprompt` fires once, early — often before any of this mounts —
 * so a listener registered here would miss it. `main.tsx` catches it and stashes
 * the event on `window`; this hook picks up whatever is already there and also
 * listens, for the case where the browser fires it later.
 */
export function useInstallPrompt(): InstallState {
  const [event, setEvent] = useState<InstallPromptEvent | null>(
    () => (window as { __installPrompt?: InstallPromptEvent }).__installPrompt ?? null,
  )
  const [installed, setInstalled] = useState(standalone)

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEvent(e as InstallPromptEvent) }
    const onInstalled = () => { setInstalled(true); setEvent(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return { kind: 'installed' }
  if (event) {
    return {
      kind: 'available',
      install: async () => {
        await event.prompt()
        const { outcome } = await event.userChoice
        // The event is single-use either way: a dismissed prompt cannot be
        // re-shown from the same one.
        setEvent(null)
        delete (window as { __installPrompt?: InstallPromptEvent }).__installPrompt
        if (outcome === 'accepted') setInstalled(true)
      },
    }
  }
  return isIos() ? { kind: 'manual' } : { kind: 'none' }
}
