import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import * as log from '@/data/practiceLog'
import * as repo from '@/data/repo'
import type { Template } from '@/domain/types'
import { PracticeLog } from './PracticeLog'
import { todayDate } from './audioFiles'

let talk: Template

beforeEach(async () => {
  await db.delete()
  await db.open()
  talk = await repo.createTemplate({ name: 'Talk', icon: 'mic', color: '#10B981', defaultDurationMin: 30 })
  useUi.setState({ toast: null })
})

afterEach(async () => {
  cleanup()
  await new Promise((r) => setTimeout(r, 20))
})

const toast = () => useUi.getState().toast?.message

function drop(target: Element, files: File[]) {
  fireEvent.dragOver(target, { dataTransfer: { files, types: ['Files'] } })
  fireEvent.drop(target, { dataTransfer: { files, types: ['Files'] } })
}

describe('PracticeLog', () => {
  it('shows only a prompt when the activity has no log', async () => {
    render(<PracticeLog template={talk} />)
    expect(await screen.findByRole('button', { name: 'Start a practice log for every Talk session' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add entry' })).toBeNull()
  })

  it('adds a text entry', async () => {
    render(<PracticeLog template={talk} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Start a practice log for every Talk session' }))
    await userEvent.type(screen.getByLabelText('Session notes'), 'Pause after the first sentence.')
    await userEvent.click(screen.getByRole('button', { name: 'Save entry' }))
    expect(await screen.findByText('Pause after the first sentence.')).toBeInTheDocument()
    expect((await log.liveEntries(talk.id)).map((e) => e.text)).toEqual(['Pause after the first sentence.'])
  })

  it('dropping a memo creates an entry dated by the file', async () => {
    render(<PracticeLog template={talk} />)
    const section = await screen.findByRole('region', { name: 'Practice log' })
    const memo = new File(['abc'], 'New Recording.m4a', { type: '', lastModified: new Date(2026, 11, 2, 9).getTime() })
    drop(section, [memo])
    expect(await screen.findByText('Wed 2 Dec')).toBeInTheDocument()
    const [entry] = await log.liveEntries(talk.id)
    expect(entry!.recordings[0]).toMatchObject({ name: 'New Recording.m4a', mime: 'audio/mp4', sizeBytes: 3 })
  })

  it('dropping a memo on an entry adds it to that entry', async () => {
    const entry = await log.addLogEntry(talk.id, '2026-12-01', 'Notes')
    render(<PracticeLog template={talk} />)
    const card = (await screen.findByText('Notes')).closest('[data-entry]')!
    drop(card, [new File(['abc'], 'take.m4a', { type: 'audio/mp4' })])
    await waitFor(async () => expect((await db.logEntries.get(entry.id))!.recordings).toHaveLength(1))
    expect(await log.liveEntries(talk.id)).toHaveLength(1)
  })

  it('refuses a file that is not audio', async () => {
    render(<PracticeLog template={talk} />)
    drop(await screen.findByRole('region', { name: 'Practice log' }), [new File(['x'], 'notes.pdf', { type: 'application/pdf' })])
    await waitFor(() => expect(toast()).toBe("That isn't an audio file."))
    expect(await log.liveEntries(talk.id)).toEqual([])
  })

  it('removing an entry asks first', async () => {
    await log.addLogEntry(talk.id, '2026-12-01', 'Notes')
    render(<PracticeLog template={talk} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove entry' }))
    expect(screen.getByText("Remove this entry? It can't be undone.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.getByText('Notes')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove entry' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(screen.queryByText('Notes')).toBeNull())
    expect(await log.liveEntries(talk.id)).toEqual([])
  })

  it('edits an entry', async () => {
    await log.addLogEntry(talk.id, '2026-12-01', 'Notes')
    render(<PracticeLog template={talk} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit entry' }))
    const notes = screen.getByLabelText('Session notes')
    await userEvent.clear(notes)
    await userEvent.type(notes, 'Better notes')
    await userEvent.click(screen.getByRole('button', { name: 'Save entry' }))
    expect(await screen.findByText('Better notes')).toBeInTheDocument()
  })

  it('ticks a checklist item in an entry, even read-only', async () => {
    const entry = await log.addLogEntry(talk.id, '2026-12-01', '- [ ] Intro\n- [x] Outro')
    render(<PracticeLog template={talk} readOnly />)
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Intro' }))
    await waitFor(async () => expect((await db.logEntries.get(entry.id))!.text).toBe('- [x] Intro\n- [x] Outro'))
  })

  it('copy for Claude writes the log to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await log.addLogEntry(talk.id, '2026-12-01', 'Notes')
    render(<PracticeLog template={talk} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Copy for Claude' }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(writeText.mock.calls[0]![0]).toContain('Sessions, newest first:')
  })

  it('shows a message when a recording is not on this computer', async () => {
    const entry = await log.addRecordingAsEntry(talk.id, '2026-12-01', new Blob(['abc']), { name: 'Memo', mime: 'audio/mp4', durationSec: 5 })
    await db.audio.delete(entry.recordings[0]!.id)
    render(<PracticeLog template={talk} />)
    expect(await screen.findByText("This recording isn't on this computer. Sign in to fetch it.")).toBeInTheDocument()
  })

  it('read-only shows entries without controls', async () => {
    await log.addLogEntry(talk.id, '2026-12-01', 'Notes')
    render(<PracticeLog template={talk} readOnly />)
    const section = await screen.findByRole('region', { name: 'Practice log' })
    expect(await within(section).findByText('Notes')).toBeInTheDocument()
    expect(within(section).queryAllByRole('button')).toHaveLength(0)
  })

  it('read-only shows nothing when there is no log', async () => {
    const { container } = render(<PracticeLog template={talk} readOnly />)
    await new Promise((r) => setTimeout(r, 30))
    expect(container).toBeEmptyDOMElement()
  })

  describe('recording', () => {
    class FakeRecorder {
      mimeType = 'audio/webm'
      state = 'inactive'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      start() { this.state = 'recording' }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['voice']) }); this.onstop?.() }
    }
    beforeEach(() => {
      vi.stubGlobal('MediaRecorder', FakeRecorder)
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [] }) }, configurable: true,
      })
    })
    afterEach(() => vi.unstubAllGlobals())

    it('recording adds an entry dated today', async () => {
      await log.addLogEntry(talk.id, '2026-11-01', 'Old')
      render(<PracticeLog template={talk} />)
      await userEvent.click(await screen.findByRole('button', { name: 'Record' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Stop recording' }))
      await waitFor(async () => expect(await log.liveEntries(talk.id)).toHaveLength(2))
      const [newest] = await log.liveEntries(talk.id)
      expect(newest!.date).toBe(todayDate())
      expect(newest!.recordings[0]!.name).toMatch(/^Recording \d{2}:\d{2}$/)
      expect(newest!.recordings[0]!.mime).toBe('audio/webm')
    })

    it('a take whose entry was removed meanwhile becomes a new entry', async () => {
      const entry = await log.addLogEntry(talk.id, '2026-11-01', 'Old')
      render(<PracticeLog template={talk} />)
      await userEvent.click(await screen.findByRole('button', { name: 'Edit entry' }))
      await userEvent.click(screen.getByRole('button', { name: 'Record' }))
      await log.deleteLogEntry(entry.id)
      await userEvent.click(await screen.findByRole('button', { name: 'Stop recording' }))
      await waitFor(async () => expect(await log.liveEntries(talk.id)).toHaveLength(1))
      const [kept] = await log.liveEntries(talk.id)
      expect(kept!.id).not.toBe(entry.id)
      expect(kept!.recordings).toHaveLength(1)
    })

    it('recording while an entry is open goes into that entry', async () => {
      const entry = await log.addLogEntry(talk.id, '2026-11-01', 'Old')
      render(<PracticeLog template={talk} />)
      await userEvent.click(await screen.findByRole('button', { name: 'Edit entry' }))
      await userEvent.click(screen.getByRole('button', { name: 'Record' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Stop recording' }))
      await waitFor(async () => expect((await db.logEntries.get(entry.id))!.recordings).toHaveLength(1))
      expect(await log.liveEntries(talk.id)).toHaveLength(1)
    })
  })
})
