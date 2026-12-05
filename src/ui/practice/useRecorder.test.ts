import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRecorder } from './useRecorder'

/** Just enough MediaRecorder: emits one chunk on stop, then fires onstop. */
class FakeRecorder {
  static last: FakeRecorder | null = null
  mimeType = 'audio/webm'
  state: 'inactive' | 'recording' = 'inactive'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  constructor(public stream: MediaStream) { FakeRecorder.last = this }
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['voice']) })
    this.onstop?.()
  }
}

const stopTrack = vi.fn()
const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream

beforeEach(() => {
  stopTrack.mockClear()
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) }, configurable: true,
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('useRecorder', () => {
  it('records and hands over the blob on stop', async () => {
    const onDone = vi.fn()
    const { result } = renderHook(() => useRecorder(onDone))
    expect(result.current.supported).toBe(true)
    await act(() => result.current.start())
    expect(result.current.recording).toBe(true)
    act(() => result.current.stop())
    expect(result.current.recording).toBe(false)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone.mock.calls[0]![1]).toBe('audio/webm')
    expect(stopTrack).toHaveBeenCalled()
  })

  it('offers the microphone stream while recording, for the level meter', async () => {
    const { result } = renderHook(() => useRecorder(vi.fn()))
    expect(result.current.stream).toBeNull()
    await act(() => result.current.start())
    expect(result.current.stream).toBe(stream)
    act(() => result.current.stop())
    expect(result.current.stream).toBeNull()
  })

  it('stops and hands over on unmount', async () => {
    const onDone = vi.fn()
    const { result, unmount } = renderHook(() => useRecorder(onDone))
    await act(() => result.current.start())
    unmount()
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(stopTrack).toHaveBeenCalled()
  })

  it('reports a denied microphone', async () => {
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    const onDone = vi.fn()
    const { result } = renderHook(() => useRecorder(onDone))
    await act(() => result.current.start())
    expect(result.current.recording).toBe(false)
    expect(result.current.error).toBe("Weekbeat can't use the microphone. Allow it in the browser's site settings.")
    expect(onDone).not.toHaveBeenCalled()
  })

  it('is unsupported without MediaRecorder', () => {
    vi.stubGlobal('MediaRecorder', undefined)
    const { result } = renderHook(() => useRecorder(vi.fn()))
    expect(result.current.supported).toBe(false)
  })

  it('closing before the microphone is allowed leaves it off', async () => {
    let allow!: (s: MediaStream) => void
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockReturnValue(new Promise((r) => { allow = r }))
    const onDone = vi.fn()
    FakeRecorder.last = null
    const { result, unmount } = renderHook(() => useRecorder(onDone))
    let starting!: Promise<void>
    act(() => { starting = result.current.start() })
    unmount()
    allow(stream)
    await starting
    expect(FakeRecorder.last).toBeNull()
    expect(stopTrack).toHaveBeenCalled()
  })

  it('a second click while the permission prompt is open starts nothing more', async () => {
    let allow!: (s: MediaStream) => void
    const getUserMedia = navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>
    getUserMedia.mockReturnValue(new Promise((r) => { allow = r }))
    const { result } = renderHook(() => useRecorder(vi.fn()))
    let first!: Promise<void>
    let second!: Promise<void>
    act(() => { first = result.current.start(); second = result.current.start() })
    allow(stream)
    await act(() => Promise.all([first, second]).then(() => {}))
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  })
})
