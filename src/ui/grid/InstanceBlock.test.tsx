import { DndContext } from '@dnd-kit/core'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import { SLOT } from '@/domain/time'
import type { Instance, Routine, Template } from '@/domain/types'
import { InstanceBlock } from './InstanceBlock'
import { heightFor } from './geometry'

let routine: Routine
let brusle: Instance
let template: Template

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
  brusle = (await db.instances.toArray()).find((i) => i.weekday === 0)! // a Monday block
  template = (await db.templates.get(brusle.templateId))!
})

function Block({ instance }: { instance: Instance }) {
  return (
    <DndContext>
      <div style={{ position: 'relative' }}>
        <InstanceBlock
          instance={instance}
          template={template}
          bounds={{ start: routine.dayStart, end: routine.dayEnd }}
          lane={0}
          lanes={1}
        />
      </div>
    </DndContext>
  )
}

describe('InstanceBlock height', () => {
  it('follows the persisted duration when it changes, e.g. a reset', () => {
    const custom: Instance = { ...brusle, durationMin: brusle.durationMin + SLOT, customDuration: true }
    const { rerender } = render(<Block instance={custom} />)
    const block = screen.getByTestId(`instance-${brusle.id}`)
    expect(block.style.height).toBe(`${heightFor(custom.durationMin)}px`)

    // Reset restores the template default; the block must re-render to match,
    // never freeze at the previous height.
    const reset: Instance = { ...brusle, durationMin: template.defaultDurationMin, customDuration: false }
    rerender(<Block instance={reset} />)
    expect(block.style.height).toBe(`${heightFor(template.defaultDurationMin)}px`)
  })
})
