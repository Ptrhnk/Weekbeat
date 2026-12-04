import { describe, expect, it } from 'vitest'
import { isIconName, suggestIcon } from './icons'

describe('suggestIcon with whole words', () => {
  const whole = (text: string) => suggestIcon(text, { wholeWords: true })

  it('does not match a word that only starts like a keyword', () => {
    expect(whole('Cardio')).not.toBe('car')
    expect(whole('Skills')).not.toBe('snowflake')
    expect(whole('Teaching')).not.toBe('coffee')
    expect(whole('Catch up')).not.toBe('cat')
  })

  it('matches any whole word in the name, plurals included', () => {
    expect(whole('Guitar practice')).toBe('guitar')
    expect(whole('Morning run')).toBe('run')
    expect(whole('Board games')).toBe('gamepad-2')
  })

  it('still matches prefixes while typing by default', () => {
    expect(suggestIcon('cof')).toBe('coffee')
  })
})

describe('isIconName', () => {
  it('knows the icon set', () => {
    expect(isIconName('heart-pulse')).toBe(true)
    expect(isIconName('cardio')).toBe(false)
  })
})
