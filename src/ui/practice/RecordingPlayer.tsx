import { useEffect, useState } from 'react'
import { formatClock } from '@/data/practiceCopy'
import { recordingBlob } from '@/data/sync/audioBackup'
import type { Recording } from '@/domain/types'

/** One recording: the browser's own player, fed from local audio or fetched
 *  from the backup. Says so plainly when the audio can't be reached. */
export function RecordingPlayer({ recording }: { recording: Recording }) {
  const [state, setState] = useState<{ url: string | null; missing: boolean }>({ url: null, missing: false })

  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    void recordingBlob(recording.id).then((blob) => {
      if (cancelled) return
      if (!blob) { setState({ url: null, missing: true }); return }
      url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null
      setState({ url, missing: false })
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [recording.id])

  return (
    <div className="recording">
      <div className="recording__meta">
        <span className="recording__name">{recording.name}</span>
        {recording.durationSec > 0 && <span className="recording__time">{formatClock(recording.durationSec)}</span>}
      </div>
      {state.missing
        ? <p className="recording__missing">This recording isn't on this computer. Sign in to fetch it.</p>
        : <audio className="recording__audio" controls preload="metadata" src={state.url ?? undefined} aria-label={recording.name} />}
    </div>
  )
}
