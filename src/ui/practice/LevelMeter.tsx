import { useEffect, useRef } from 'react'

const BARS = 5
/** Quieter than this reads as silence: room hiss sits around -60 dB. */
const FLOOR_DB = -55

/**
 * How loud a slice of audio is, from 0 (silence) to 1 (full scale). Loudness
 * is the RMS in decibels, spread over FLOOR_DB to 0 dB, because a voice a
 * metre from a laptop mic peaks far below full scale: a linear scale would
 * barely move.
 */
export function levelFromSamples(samples: Float32Array): number {
  let sum = 0
  for (const s of samples) sum += s * s
  const rms = Math.sqrt(sum / samples.length)
  if (rms === 0) return 0
  const db = 20 * Math.log10(rms)
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB))
}

/**
 * A live microphone level while recording, so a dead or muted input shows
 * as flat bars instead of being found out after the take. Reads the same
 * stream the recorder uses. It draws straight to the bars each frame, not
 * through React state, so 60 updates a second never re-render the log.
 */
export function LevelMeter({ stream }: { stream: MediaStream }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([])

  useEffect(() => {
    const Ctx = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    let ctx: AudioContext | null = null
    let frame = 0
    try {
      const audio = new Ctx()
      ctx = audio
      const source = audio.createMediaStreamSource(stream)
      const analyser = audio.createAnalyser()
      analyser.fftSize = 1024
      // Some WebKit builds only run a graph that reaches the speakers; a muted
      // gain gets it there without playing the voice back.
      const mute = audio.createGain()
      mute.gain.value = 0
      source.connect(analyser)
      analyser.connect(mute)
      mute.connect(audio.destination)
      // The context is made after the permission prompt, when the click that
      // started recording may no longer count as a gesture.
      void audio.resume()

      const samples = new Float32Array(analyser.fftSize)
      let shown = 0
      const draw = () => {
        analyser.getFloatTimeDomainData(samples)
        const level = levelFromSamples(samples)
        // Rise at once, fall gently, so a syllable reads as a bounce rather
        // than a flicker.
        shown = level > shown ? level : shown * 0.9 + level * 0.1
        bars.current.forEach((bar, i) => {
          if (!bar) return
          const fill = Math.min(1, Math.max(0, shown * BARS - i))
          bar.style.transform = `scaleY(${0.2 + 0.8 * fill})`
          bar.style.opacity = String(0.35 + 0.65 * fill)
        })
        frame = requestAnimationFrame(draw)
      }
      frame = requestAnimationFrame(draw)
    } catch {
      // A stream the browser cannot analyse still records; it just has no meter.
      void ctx?.close()
      return
    }
    return () => {
      cancelAnimationFrame(frame)
      void ctx?.close()
    }
  }, [stream])

  return (
    <span className="level-meter" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} className="level-meter__bar" ref={(el) => { bars.current[i] = el }} />
      ))}
    </span>
  )
}
