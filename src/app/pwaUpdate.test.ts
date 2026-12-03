import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from './store'
import { watchForUpdates, type RegisterSW } from './pwaUpdate'

type Options = Parameters<RegisterSW>[0]

let options: Options
let updateSW: ReturnType<typeof vi.fn>
let stop: () => void

beforeEach(() => {
  useUi.setState({ updateReady: null })
  updateSW = vi.fn().mockResolvedValue(undefined)
  stop = watchForUpdates((opts) => { options = opts; return updateSW })
})

afterEach(() => stop())

describe('watchForUpdates', () => {
  it('hands the reload to the toast when a new version is waiting', () => {
    options!.onNeedRefresh!()
    const reload = useUi.getState().updateReady
    expect(reload).toBeTypeOf('function')
    reload!()
    expect(updateSW).toHaveBeenCalledWith(true)
  })

  it('checks for a new version when the app comes back to the foreground', () => {
    const registration = { update: vi.fn().mockResolvedValue(undefined) } as unknown as ServiceWorkerRegistration
    options!.onRegisteredSW!('/sw.js', registration)
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(registration.update).toHaveBeenCalledTimes(1)
  })
})
