import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Routine, Template } from '@/domain/types'
import { ROW_HEIGHT } from './geometry'
import { WeekGrid } from './WeekGrid'

let routine: Routine
let templates: Template[]
let instances: Instance[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
  templates = await db.templates.toArray()
  instances = await db.instances.toArray()
})

describe('WeekGrid', () => {
  it('renders seven day headers in Po–Ne order', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const headers = screen.getAllByRole('columnheader')
    expect(headers.map((h) => h.textContent)).toEqual(['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'])
  })

  it('labels the gutter on the hour only, from day start to day end', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const gutter = screen.getByTestId('time-gutter')
    expect(within(gutter).getByText('08:00')).toBeInTheDocument()
    expect(within(gutter).getByText('23:00')).toBeInTheDocument()
    expect(within(gutter).queryByText('08:30')).not.toBeInTheDocument()
    expect(within(gutter).queryByText('23:30')).not.toBeInTheDocument()
  })

  it('keeps half-hour grid lines by default', () => {
    const { container } = render(
      <WeekGrid routine={routine} templates={templates} instances={instances} />,
    )
    expect(container.querySelector('.week-grid')).not.toHaveClass('week-grid--flat')
  })

  it('flattens to hourly lines when half-hour lines are switched off', () => {
    const { container } = render(
      <WeekGrid routine={routine} templates={templates} instances={instances} showHalfHourLines={false} />,
    )
    expect(container.querySelector('.week-grid')).toHaveClass('week-grid--flat')
    // The half-hour rows are the ones whose border the flat rule dims.
    expect(container.querySelectorAll('.day-column__slot--half').length).toBeGreaterThan(0)
  })

  it('positions a block by its start and sizes it by its duration', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const monday = screen.getByTestId('day-column-0')
    const brusle = within(monday).getByText('Brusle').closest('[data-instance-id]') as HTMLElement
    // 17:00 is 18 slots after 08:00; the template lasts 60 minutes.
    expect(brusle.style.top).toBe(`${18 * ROW_HEIGHT}px`)
    expect(brusle.style.height).toBe(`${2 * ROW_HEIGHT}px`)
  })

  it('splits overlapping free blocks into side-by-side lanes', () => {
    const piano = templates.find((t) => t.name === 'Piano')!
    const extra: Instance[] = [
      { id: 'x1', routineId: routine.id, templateId: piano.id, weekday: 1, startMin: 660 as never,
        durationMin: 60, customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true },
      { id: 'x2', routineId: routine.id, templateId: piano.id, weekday: 1, startMin: 690 as never,
        durationMin: 60, customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true },
    ]
    render(<WeekGrid routine={routine} templates={templates} instances={[...instances, ...extra]} />)
    const tuesday = screen.getByTestId('day-column-1')
    const first = within(tuesday).getByTestId('instance-x1')
    const second = within(tuesday).getByTestId('instance-x2')
    expect(first.style.width).toBe('50%')
    expect(second.style.left).toBe('50%')
  })

  it('marks the editing and selected instances', () => {
    const template = templates[0]!
    const inst: Instance = {
      id: 'i1', routineId: routine.id, templateId: template.id,
      weekday: 0, startMin: 540 as never, durationMin: 60,
      customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true,
    }
    render(<WeekGrid routine={routine} templates={templates} instances={[inst]}
      editingInstanceId="i1" selection={['i1']} />)
    const block = screen.getByTestId('instance-i1')
    expect(block.className).toContain('instance-block--editing')
    expect(block.className).toContain('instance-block--selected')
  })

  it('renders an instance whose template is archived, at full width (no ghost lane)', () => {
    const template = templates[0]!
    const archivedTemplate: Template = { ...template, archived: true }
    const others = templates.filter((t) => t.id !== template.id)
    const inst: Instance = {
      id: 'arch-1', routineId: routine.id, templateId: template.id,
      weekday: 1, startMin: 780 as never, durationMin: 60,
      customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true,
    }
    render(
      <WeekGrid routine={routine} templates={[archivedTemplate, ...others]} instances={[inst]} />,
    )
    const block = screen.getByTestId('instance-arch-1')
    expect(block.style.width).toBe('100%')
  })
})
