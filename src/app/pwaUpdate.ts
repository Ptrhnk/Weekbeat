import { useUi } from './store'

/** The shape of vite-plugin-pwa's `registerSW`, taken as a parameter so tests can stand in for it. */
export type RegisterSW = (options: {
  onNeedRefresh?: () => void
  onRegisteredSW?: (swUrl: string, registration: ServiceWorkerRegistration | undefined) => void
}) => (reloadPage?: boolean) => Promise<void>

/** A home-screen app can stay open for days; look for a deploy at least this often. */
const CHECK_EVERY_MS = 60 * 60 * 1000

/**
 * Registers the service worker in prompt mode: a new deploy waits instead of
 * swapping code under an open page, and the toast offers the reload. Phones
 * rarely reload a resumed app, so a return to the foreground also checks.
 * Returns a stop function (tests; the app never stops watching).
 */
export function watchForUpdates(registerSW: RegisterSW): () => void {
  let registration: ServiceWorkerRegistration | undefined
  const check = () => { void registration?.update().catch(() => {}) }
  const onVisible = () => { if (document.visibilityState === 'visible') check() }

  const updateSW = registerSW({
    onNeedRefresh: () => useUi.getState().setUpdateReady(() => void updateSW(true)),
    onRegisteredSW: (_url, reg) => { registration = reg },
  })
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(check, CHECK_EVERY_MS)

  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}
