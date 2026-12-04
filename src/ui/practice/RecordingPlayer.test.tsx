import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { setAudioRemote, type AudioStore } from '@/data/sync/audioBackup'
import type { Recording } from '@/domain/types'
import { RecordingPlayer } from './RecordingPlayer'

const rec: Recording = { id: 'r1', name: 'Memo', mime: 'audio/mp4', durationSec: 65, sizeBytes: 3 }

function store(download: AudioStore['download']): AudioStore {
  return { upload: vi.fn(), remove: vi.fn(), download }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})
afterEach(() => { cleanup(); setAudioRemote(null) })

describe('RecordingPlayer', () => {
  it('plays a local recording straight away', async () => {
    await db.audio.put({ id: 'r1', blob: new Blob(['abc']), uploaded: true, removed: false })
    render(<RecordingPlayer recording={rec} />)
    expect(await screen.findByLabelText('Memo')).toBeInTheDocument()
    expect(screen.getByText('1:05')).toBeInTheDocument()
  })

  it('fetches a recording not on this computer only when asked to play it', async () => {
    const download = vi.fn().mockResolvedValue(new Blob(['abc']))
    setAudioRemote({ store: store(download), userId: 'u' })
    render(<RecordingPlayer recording={rec} />)
    const load = await screen.findByRole('button', { name: 'Play Memo' })
    expect(download).not.toHaveBeenCalled()
    await userEvent.click(load)
    await waitFor(() => expect(download).toHaveBeenCalledWith('u/r1'))
    expect(await screen.findByLabelText('Memo')).toBeInTheDocument()
  })

  it('says so when the fetch fails', async () => {
    setAudioRemote({ store: store(vi.fn().mockRejectedValue(new Error('offline'))), userId: 'u' })
    render(<RecordingPlayer recording={rec} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Play Memo' }))
    expect(await screen.findByText("Couldn't fetch this recording. Check your connection.")).toBeInTheDocument()
  })

  it('asks to sign in when signed out and the audio is elsewhere', async () => {
    render(<RecordingPlayer recording={rec} />)
    expect(await screen.findByText("This recording isn't on this computer. Sign in to fetch it.")).toBeInTheDocument()
  })
})
