import { describe, expect, it } from 'vitest'
import type { LogEntry } from '@/domain/types'
import { buildPracticeCopy } from './practiceCopy'

function entry(date: string, over: Partial<LogEntry> = {}): LogEntry {
  return { id: date, templateId: 't', date, recordings: [], updatedAt: 1, deletedAt: null, dirty: false, ...over }
}

describe('buildPracticeCopy', () => {
  it('lists sessions newest first with recordings marked', () => {
    const text = buildPracticeCopy({
      name: 'Self-expression',
      playbook: '## Warm up\n- Breathe',
      entries: [
        entry('2026-12-04', {
          text: 'Rushed the opening.',
          recordings: [{ id: 'r', name: 'Memo', mime: 'audio/mp4', durationSec: 252, sizeBytes: 1 }],
        }),
        entry('2026-12-01', { text: 'Too many "basically".' }),
      ],
    })
    expect(text).toBe([
      'My practice log for Self-expression in Weekbeat.',
      '',
      'Playbook: Self-expression',
      '## Warm up\n- Breathe',
      '',
      'Sessions, newest first:',
      '',
      'Fri 4 Dec 2026',
      '(recording, 4:12)',
      'Rushed the opening.',
      '',
      'Tue 1 Dec 2026',
      'Too many "basically".',
      '',
      'Review my sessions and coach me: what is improving, what to work on next. If the playbook should change, write its whole new version under a line "Playbook: Self-expression", so I can paste it into Weekbeat.',
    ].join('\n'))
  })

  it('leaves out the playbook when there is none', () => {
    const text = buildPracticeCopy({ name: 'Talk', entries: [entry('2026-12-01', { text: 'x' })] })
    expect(text).not.toContain('Playbook: Talk\n')
    expect(text.startsWith('My practice log for Talk in Weekbeat.\n\nSessions, newest first:')).toBe(true)
  })

  it('copies at most 30 sessions', () => {
    const day = (i: number) => new Date(2026, 10, 30 - i).toLocaleDateString('sv')
    const entries = Array.from({ length: 35 }, (_, i) => entry(day(i), { text: 'x' }))
    const text = buildPracticeCopy({ name: 'Talk', entries })
    expect(text.match(/^\w{3} \d{1,2} \w{3} 2026$/gm)).toHaveLength(30)
  })
})
