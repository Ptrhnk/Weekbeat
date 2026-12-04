import { describe, expect, it } from 'vitest'
import { buildClaudeInstructions } from './claudeInstructions'

describe('buildClaudeInstructions', () => {
  it('includes the format, the activities and the current week', () => {
    const current = 'Routine: Summer\nMon\n09:00-09:30 Breakfast'
    const text = buildClaudeInstructions({ activities: ['Breakfast', 'Deep work'], current, icons: [] })
    expect(text).toContain('Routine:')
    expect(text).toMatch(/^\d{2}:\d{2}-\d{2}:\d{2} /m)
    expect(text).toContain('Breakfast')
    expect(text).toContain('Deep work')
    expect(text).toContain(current)
  })
})

describe('Note lines in the instructions', () => {
  it('explains the Note format', () => {
    const text = buildClaudeInstructions({ activities: [], current: '', icons: [] })
    expect(text).toContain('Note:')
    expect(text).not.toContain('No notes inside the block lines')
  })
})

describe('icons in the instructions', () => {
  it('asks for a bracketed icon on new activities and lists the icons', () => {
    const text = buildClaudeInstructions({ activities: [], current: '', icons: ['dumbbell', 'guitar'] })
    expect(text).toContain('[heart-pulse]')
    expect(text).toContain('dumbbell, guitar')
  })
})
