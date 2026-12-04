import { beforeEach, describe, expect, it } from 'vitest'
import { applyShade, initShade, isShade, SHADE_KEY } from './shade'

describe('app shade', () => {
  beforeEach(() => { localStorage.clear(); delete document.documentElement.dataset.shade })

  it('starts on navy when nothing is stored', () => {
    initShade()
    expect(document.documentElement.dataset.shade).toBe('navy')
  })

  it('restores the stored shade, and ignores one this build does not know', () => {
    localStorage.setItem(SHADE_KEY, 'slate')
    initShade()
    expect(document.documentElement.dataset.shade).toBe('slate')
    localStorage.setItem(SHADE_KEY, 'purple')
    initShade()
    expect(document.documentElement.dataset.shade).toBe('navy')
  })

  it('applyShade sets the page shade', () => {
    applyShade('stone')
    expect(document.documentElement.dataset.shade).toBe('stone')
    expect(isShade('graphite')).toBe(true)
    expect(isShade('x')).toBe(false)
  })
})
