import { DndContext } from '@dnd-kit/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

function Block({ instance, activity = template, hasLog }: { instance: Instance; activity?: Template; hasLog?: boolean }) {
  return (
    <DndContext>
      <div style={{ position: 'relative' }}>
        <InstanceBlock
          instance={instance}
          template={activity}
          hasLog={hasLog}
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

describe('InstanceBlock selection', () => {
  it('routes plain / cmd / shift clicks to the right selection callback', () => {
    const onSelect = vi.fn()
    const onAdditiveSelect = vi.fn()
    const onRangeSelect = vi.fn()
    render(
      <DndContext>
        <InstanceBlock instance={brusle} template={template}
          bounds={{ start: routine.dayStart, end: routine.dayEnd }} lane={0} lanes={1}
          onSelect={onSelect} onAdditiveSelect={onAdditiveSelect} onRangeSelect={onRangeSelect} />
      </DndContext>,
    )
    const block = screen.getByTestId(`instance-${brusle.id}`)
    fireEvent.click(block)
    expect(onSelect).toHaveBeenCalledWith(brusle.id)
    fireEvent.click(block, { metaKey: true })
    expect(onAdditiveSelect).toHaveBeenCalledWith(brusle.id)
    fireEvent.click(block, { shiftKey: true })
    expect(onRangeSelect).toHaveBeenCalledWith(brusle.id)
    expect(onSelect).toHaveBeenCalledTimes(1) // only the plain click opened the editor
  })

  it('applies editing and selected outline classes', () => {
    render(
      <DndContext>
        <InstanceBlock instance={brusle} template={template}
          bounds={{ start: routine.dayStart, end: routine.dayEnd }} lane={0} lanes={1}
          editing selected />
      </DndContext>,
    )
    const block = screen.getByTestId(`instance-${brusle.id}`)
    expect(block.className).toContain('instance-block--editing')
    expect(block.className).toContain('instance-block--selected')
  })
})


describe('InstanceBlock note marker', () => {
  it('marks a block that has a note', () => {
    const { rerender } = render(<Block instance={brusle} />)
    expect(screen.queryByLabelText('has note')).not.toBeInTheDocument()
    rerender(<Block instance={{ ...brusle, note: 'x' }} />)
    expect(screen.getByLabelText('has note')).toBeInTheDocument()
  })
})

describe('InstanceBlock playbook and log markers', () => {
  it('marks a session whose activity has a playbook or a practice log', () => {
    const { rerender } = render(<Block instance={brusle} />)
    expect(screen.queryByLabelText('has playbook')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('has practice log')).not.toBeInTheDocument()
    rerender(<Block instance={brusle} activity={{ ...template, playbook: '## Level 1' }} hasLog />)
    expect(screen.getByLabelText('has playbook')).toBeInTheDocument()
    expect(screen.getByLabelText('has practice log')).toBeInTheDocument()
  })
})
