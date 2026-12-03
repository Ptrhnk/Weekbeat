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
export function watchForUpdates(
  registerSW: RegisterSW,
  reload: () => void = () => window.location.reload(),
): () => void {
  let registration: ServiceWorkerRegistration | undefined
  const check = () => { void registration?.update().catch(() => {}) }
  const onVisible = () => { if (document.visibilityState === 'visible') check() }

  // The plugin's own updateSW only reloads when this page is handed over to the
  // new worker, which never happens to a page no worker controls (a hard
  // reload, or the first deploy after switching to prompt mode). Waiting for
  // the new worker to activate and then reloading works for every page.
  const refresh = () => {
    const waiting = registration?.waiting
    if (!waiting) { reload(); return }
    waiting.addEventListener('statechange', () => { if (waiting.state === 'activated') reload() })
    waiting.postMessage({ type: 'SKIP_WAITING' })
  }

  registerSW({
    onNeedRefresh: () => useUi.getState().setUpdateReady(refresh),
    onRegisteredSW: (_url, reg) => { registration = reg },
  })
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(check, CHECK_EVERY_MS)

  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}
