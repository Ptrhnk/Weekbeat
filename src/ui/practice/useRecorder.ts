import { useCallback, useEffect, useRef, useState } from 'react'

const DENIED = "Weekbeat can't use the microphone. Allow it in the browser's site settings."

export type Recorder = {
  supported: boolean
  recording: boolean
  /** The microphone while a take runs, for the level meter. */
  stream: MediaStream | null
  elapsedSec: number
  error: string | null
  start: () => Promise<void>
  stop: () => void
}

/**
 * Records from the microphone in whatever format the browser offers (webm/opus
 * in Chrome, mp4/aac in Safari). `onDone` gets the audio when recording stops,
 * including when the panel closes mid-take: a session is never thrown away.
 */
export function useRecorder(onDone: (blob: Blob, mime: string) => void): Recorder {
  const supported = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const [recording, setRecording] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  // The permission prompt can sit open: a second click must not start a second
  // take, and a panel closed meanwhile must not leave the microphone on.
  const starting = useRef(false)
  const mounted = useRef(true)
  const done = useRef(onDone)
  done.current = onDone

  const stop = useCallback(() => {
    const r = recorder.current
    if (r && r.state !== 'inactive') r.stop()
  }, [])

  const start = useCallback(async () => {
    if (!supported || recorder.current || starting.current) return
    starting.current = true
    setError(null)
    let mic: MediaStream
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      starting.current = false
      if (mounted.current) setError(DENIED)
      return
    }
    starting.current = false
    if (!mounted.current) {
      for (const track of mic.getTracks()) track.stop()
      return
    }
    const r = new MediaRecorder(mic)
    const chunks: Blob[] = []
    r.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    r.onstop = () => {
      for (const track of mic.getTracks()) track.stop()
      recorder.current = null
      setRecording(false)
      setStream(null)
      const mime = r.mimeType || 'audio/webm'
      if (chunks.length > 0) done.current(new Blob(chunks, { type: mime }), mime)
    }
    recorder.current = r
    r.start()
    setElapsedSec(0)
    setStream(mic)
    setRecording(true)
  }, [supported])

  // A running clock while recording.
  useEffect(() => {
    if (!recording) return
    const startedAt = Date.now()
    const id = window.setInterval(() => setElapsedSec(Math.floor((Date.now() - startedAt) / 1000)), 500)
    return () => window.clearInterval(id)
  }, [recording])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; stop() }
  }, [stop])

  return { supported, recording, stream, elapsedSec, error, start, stop }
}
