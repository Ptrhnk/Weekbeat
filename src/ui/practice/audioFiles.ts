/** Extensions accepted even when the browser reports no type: a memo dragged
 *  out of Voice Memos can arrive with an empty MIME type. */
const AUDIO_TYPES: Record<string, string> = {
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  caf: 'audio/x-caf',
}

const extension = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''

export function isAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || extension(file.name) in AUDIO_TYPES
}

export function audioMime(file: File): string {
  return file.type || AUDIO_TYPES[extension(file.name)] || 'application/octet-stream'
}

const pad = (n: number) => String(n).padStart(2, '0')
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The day the file was recorded (its last change), as a log entry date. */
export function fileDate(file: File): string {
  return localDay(new Date(file.lastModified))
}

export function todayDate(): string {
  return localDay(new Date())
}

/** Seconds of audio, read from the file's metadata. 0 when the browser can't
 *  tell within 5 s, so a stubborn file never blocks adding it. */
export function readDurationSec(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    if (typeof URL.createObjectURL !== 'function') { resolve(0); return }
    const url = URL.createObjectURL(blob)
    const audio = new Audio()
    let timer = 0
    const done = (seconds: number) => {
      window.clearTimeout(timer)
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(seconds) ? Math.round(seconds) : 0)
    }
    timer = window.setTimeout(() => done(0), 5000)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => done(audio.duration)
    audio.onerror = () => done(0)
    audio.src = url
  })
}
