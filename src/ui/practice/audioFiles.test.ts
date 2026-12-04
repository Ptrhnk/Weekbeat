import { describe, expect, it } from 'vitest'
import { audioMime, fileDate, isAudioFile, todayDate } from './audioFiles'

describe('audio files', () => {
  it('accepts a Voice Memos file with no MIME type', () => {
    const memo = new File([], 'New Recording 3.m4a', { type: '' })
    expect(isAudioFile(memo)).toBe(true)
    expect(audioMime(memo)).toBe('audio/mp4')
  })

  it('accepts any audio type and keeps it', () => {
    const file = new File([], 'take.webm', { type: 'audio/webm' })
    expect(isAudioFile(file)).toBe(true)
    expect(audioMime(file)).toBe('audio/webm')
  })

  it('refuses a PDF', () => {
    expect(isAudioFile(new File([], 'notes.pdf', { type: 'application/pdf' }))).toBe(false)
  })

  it('fileDate uses the local calendar day of lastModified', () => {
    const file = new File([], 'a.m4a', { lastModified: new Date(2026, 11, 2, 23, 30).getTime() })
    expect(fileDate(file)).toBe('2026-12-02')
  })

  it('todayDate is the local day as YYYY-MM-DD', () => {
    expect(todayDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
