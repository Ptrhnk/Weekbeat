import { Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatClock } from '@/data/practiceCopy'
import { canFetchRecordings, localRecordingBlob, recordingBlob } from '@/data/sync/audioBackup'
import type { Recording } from '@/domain/types'

type State =
  | { kind: 'checking' }
  | { kind: 'ready'; url: string | null; autoPlay: boolean }
  | { kind: 'elsewhere' }      // in the backup: fetched when played
  | { kind: 'fetching' }
  | { kind: 'failed' }
  | { kind: 'signed-out' }

/**
 * One recording: the browser's own player for local audio. Audio kept only in
 * the backup is fetched when it is played, not when the panel opens, so a long
 * log doesn't download every session (the phone has little room to keep them).
 */
export function RecordingPlayer({ recording }: { recording: Recording }) {
  const [state, setState] = useState<State>({ kind: 'checking' })

  useEffect(() => {
    let cancelled = false
    void localRecordingBlob(recording.id).then((blob) => {
      if (cancelled) return
      if (blob) setState({ kind: 'ready', url: objectUrl(blob), autoPlay: false })
      else setState({ kind: canFetchRecordings() ? 'elsewhere' : 'signed-out' })
    })
    return () => { cancelled = true }
  }, [recording.id])

  // Revoke each object URL once it is no longer shown.
  const url = state.kind === 'ready' ? state.url : null
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  async function fetchAndPlay() {
    setState({ kind: 'fetching' })
    const blob = await recordingBlob(recording.id)
    setState(blob ? { kind: 'ready', url: objectUrl(blob), autoPlay: true } : { kind: 'failed' })
  }

  return (
    <div className="recording">
      <div className="recording__meta">
        <span className="recording__name">{recording.name}</span>
        {recording.durationSec > 0 && <span className="recording__time">{formatClock(recording.durationSec)}</span>}
      </div>
      {state.kind === 'ready' && (
        <audio
          className="recording__audio" controls preload="metadata" autoPlay={state.autoPlay}
          src={state.url ?? undefined} aria-label={recording.name}
        />
      )}
      {(state.kind === 'elsewhere' || state.kind === 'fetching') && (
        <button
          type="button" className="recording__fetch" aria-label={`Play ${recording.name}`}
          disabled={state.kind === 'fetching'} onClick={() => void fetchAndPlay()}
        >
          <Play size={14} /> {state.kind === 'fetching' ? 'Fetching…' : 'Play'}
        </button>
      )}
      {state.kind === 'failed' && <p className="recording__missing">Couldn't fetch this recording. Check your connection.</p>}
      {state.kind === 'signed-out' && <p className="recording__missing">This recording isn't on this computer. Sign in to fetch it.</p>}
    </div>
  )
}

function objectUrl(blob: Blob): string | null {
  return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null
}
