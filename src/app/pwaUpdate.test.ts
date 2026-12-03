import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from './store'
import { watchForUpdates, type RegisterSW } from './pwaUpdate'

type Options = Parameters<RegisterSW>[0]

let options: Options
let reload: ReturnType<typeof vi.fn>
let stop: () => void

/** A waiting worker that becomes active once told to skip waiting, like the real one. */
function waitingWorker() {
  const listeners: (() => void)[] = []
  const worker = {
    state: 'installed',
    postMessage: vi.fn((message: { type: string }) => {
      if (message.type !== 'SKIP_WAITING') return
      worker.state = 'activated'
      listeners.forEach((l) => l())
    }),
    addEventListener: (_type: string, listener: () => void) => { listeners.push(listener) },
  }
  return worker
}

beforeEach(() => {
  useUi.setState({ updateReady: null })
  reload = vi.fn()
  stop = watchForUpdates((opts) => { options = opts; return vi.fn() }, reload)
})

afterEach(() => stop())

describe('watchForUpdates', () => {
  it('offers the refresh when a new version is waiting', () => {
    options!.onNeedRefresh!()
    expect(useUi.getState().updateReady).toBeTypeOf('function')
  })

  it('activates the waiting version and reloads, even on a page no worker controls', () => {
    const waiting = waitingWorker()
    options!.onRegisteredSW!('/sw.js', { waiting } as unknown as ServiceWorkerRegistration)
    options!.onNeedRefresh!()

    useUi.getState().updateReady!()

    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('just reloads when the waiting version has already gone live', () => {
    options!.onRegisteredSW!('/sw.js', { waiting: null } as unknown as ServiceWorkerRegistration)
    options!.onNeedRefresh!()
    useUi.getState().updateReady!()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('checks for a new version when the app comes back to the foreground', () => {
    const registration = { update: vi.fn().mockResolvedValue(undefined) } as unknown as ServiceWorkerRegistration
    options!.onRegisteredSW!('/sw.js', registration)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(registration.update).toHaveBeenCalledTimes(1)
  })
})
