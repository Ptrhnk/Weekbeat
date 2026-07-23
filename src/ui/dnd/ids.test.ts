import { describe, expect, it } from 'vitest'
import { decodeDrag, decodeSlot, encodeDrag, encodeSlot } from './ids'
import type { Min, Weekday } from '@/domain/types'

describe('drag ids', () => {
  it('round-trips a template source', () => {
    const id = encodeDrag({ kind: 'template', templateId: 'abc' })
    expect(decodeDrag(id)).toEqual({ kind: 'template', templateId: 'abc' })
  })

  it('round-trips an instance source', () => {
    const id = encodeDrag({ kind: 'instance', instanceId: 'xyz' })
    expect(decodeDrag(id)).toEqual({ kind: 'instance', instanceId: 'xyz' })
  })

  it('survives ids containing the separator', () => {
    const id = encodeDrag({ kind: 'template', templateId: 'a:b:c' })
    expect(decodeDrag(id)).toEqual({ kind: 'template', templateId: 'a:b:c' })
  })

  it('returns null for anything unrecognised', () => {
    expect(decodeDrag('garbage')).toBeNull()
    expect(decodeDrag('slot:0:600')).toBeNull()
  })
})

describe('slot ids', () => {
  it('round-trips a slot', () => {
    const id = encodeSlot(3 as Weekday, 900 as Min)
    expect(decodeSlot(id)).toEqual({ weekday: 3, startMin: 900 })
  })

  it('returns null for a non-slot id', () => {
    expect(decodeSlot('template:abc')).toBeNull()
    expect(decodeSlot('slot:9:600')).toBeNull()   // invalid weekday
    expect(decodeSlot('slot:0:abc')).toBeNull()   // non-numeric start
  })
})
