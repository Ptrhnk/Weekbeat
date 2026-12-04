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
  it('explains playbooks: lasting guidance after the routine, pasted into the activity', () => {
    const text = buildClaudeInstructions({ activities: [], current: '', icons: [] }, 'rules')
    expect(text).toContain('Playbook: <activity name>')
    expect(text).toMatch(/Edit activity/)
  })

  it('asks for a bracketed icon on new activities and lists the icons', () => {
    const text = buildClaudeInstructions({ activities: [], current: '', icons: ['dumbbell', 'guitar'] })
    expect(text).toContain('[heart-pulse]')
    expect(text).toContain('dumbbell, guitar')
  })
})

describe('copying only part', () => {
  const input = { activities: ['Gym'], current: 'Routine: Summer\nMon\n07:00-08:00 Gym', icons: ['dumbbell'] }

  it('rules leave the routine out', () => {
    const text = buildClaudeInstructions(input, 'rules')
    expect(text).toContain('Rules for that answer')
    expect(text).toContain('My activities: Gym')
    expect(text).not.toContain('Routine: Summer')
  })

  it('routine is just the week, labelled', () => {
    const text = buildClaudeInstructions(input, 'routine')
    expect(text).toContain('Routine: Summer\nMon\n07:00-08:00 Gym')
    expect(text).not.toContain('Rules for that answer')
  })

  it('both is the default', () => {
    expect(buildClaudeInstructions(input)).toBe(buildClaudeInstructions(input, 'both'))
    expect(buildClaudeInstructions(input)).toContain('Rules for that answer')
    expect(buildClaudeInstructions(input)).toContain('Routine: Summer')
  })
})
