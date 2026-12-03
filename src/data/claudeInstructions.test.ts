import { describe, expect, it } from 'vitest'
import { buildClaudeInstructions } from './claudeInstructions'

describe('buildClaudeInstructions', () => {
  it('includes the format, the activities and the current week', () => {
    const current = 'Routine: Summer\nMon\n09:00-09:30 Breakfast'
    const text = buildClaudeInstructions({ activities: ['Breakfast', 'Deep work'], current })
    expect(text).toContain('Routine:')
    expect(text).toMatch(/^\d{2}:\d{2}-\d{2}:\d{2} /m)
    expect(text).toContain('Breakfast')
    expect(text).toContain('Deep work')
    expect(text).toContain(current)
  })
})
