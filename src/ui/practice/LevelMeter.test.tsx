import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LevelMeter, levelFromSamples } from './LevelMeter'

const tone = (amplitude: number) => Float32Array.from({ length: 512 }, (_, i) => amplitude * Math.sin(i / 4))

describe('levelFromSamples', () => {
  it('reads silence as nothing and full scale as everything', () => {
    expect(levelFromSamples(new Float32Array(512))).toBe(0)
    expect(levelFromSamples(tone(1))).toBeGreaterThan(0.9)
  })

  it('moves visibly for a voice well below full scale', () => {
    // About -26 dB RMS: an ordinary voice at arm's length from a laptop.
    const level = levelFromSamples(tone(0.07))
    expect(level).toBeGreaterThan(0.4)
    expect(level).toBeLessThan(0.7)
  })

  it('treats room hiss as silence', () => {
    expect(levelFromSamples(tone(0.001))).toBe(0)
  })
})

describe('LevelMeter', () => {
  it('draws its bars even where the browser has no audio analysis', () => {
    // jsdom has no AudioContext: the take still records, the bars stay flat.
    const { container } = render(<LevelMeter stream={{} as MediaStream} />)
    expect(container.querySelectorAll('.level-meter__bar')).toHaveLength(5)
  })
})
