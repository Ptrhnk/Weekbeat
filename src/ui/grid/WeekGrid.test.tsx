import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
    expect(within(gutter).getByText('09:00')).toBeInTheDocument()
    expect(within(gutter).getByText('23:00')).toBeInTheDocument()
    expect(within(gutter).queryByText('09:30')).not.toBeInTheDocument()
    expect(within(gutter).queryByText('23:30')).not.toBeInTheDocument()
  })

  it('bands the hours by default', () => {
    const { container } = render(
      <WeekGrid routine={routine} templates={templates} instances={instances} />,
    )
    expect(container.querySelector('.week-grid')).toHaveClass('week-grid--zebra')
    // Alternating 30-min slots carry the band class the zebra rule targets.
    expect(container.querySelectorAll('.day-column__slot--odd-slot').length).toBeGreaterThan(0)
  })

  it('drops the bands when zebra is switched off', () => {
    const { container } = render(
      <WeekGrid routine={routine} templates={templates} instances={instances} zebra={false} />,
    )
    expect(container.querySelector('.week-grid')).not.toHaveClass('week-grid--zebra')
  })

  it('arms the grid for creating only while the modifier is held', () => {
    const { container, rerender } = render(
      <WeekGrid routine={routine} templates={templates} instances={instances} />,
    )
    expect(container.querySelector('.week-grid')).not.toHaveClass('week-grid--creating')

    rerender(<WeekGrid routine={routine} templates={templates} instances={instances} creating />)
    expect(container.querySelector('.week-grid')).toHaveClass('week-grid--creating')
  })

  it('positions a block by its start and sizes it by its duration', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const sunday = screen.getByTestId('day-column-6')
    const brusle = within(sunday).getByText('Brusle').closest('[data-instance-id]') as HTMLElement
    // 18:00 is 18 slots after the 09:00 day start; this placement runs 120 minutes.
    expect(brusle.style.top).toBe(`${18 * ROW_HEIGHT}px`)
    expect(brusle.style.height).toBe(`${4 * ROW_HEIGHT}px`)
  })

  it('splits overlapping free blocks into side-by-side lanes', () => {
    const piano = templates.find((t) => t.name === 'Piano')!
    const extra: Instance[] = [
      { id: 'x1', routineId: routine.id, templateId: piano.id, weekday: 1, startMin: 660 as never,
        durationMin: 60, customDuration: false, updatedAt: 1, deletedAt: null, dirty: true },
      { id: 'x2', routineId: routine.id, templateId: piano.id, weekday: 1, startMin: 690 as never,
        durationMin: 60, customDuration: false, updatedAt: 1, deletedAt: null, dirty: true },
    ]
    render(<WeekGrid routine={routine} templates={templates} instances={extra} />)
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
      customDuration: false, updatedAt: 1, deletedAt: null, dirty: true,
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
      customDuration: false, updatedAt: 1, deletedAt: null, dirty: true,
    }
    render(
      <WeekGrid routine={routine} templates={[archivedTemplate, ...others]} instances={[inst]} />,
    )
    const block = screen.getByTestId('instance-arch-1')
    expect(block.style.width).toBe('100%')
  })

  it('outlines the pending placement in its day, sized to the chosen duration', () => {
    render(
      <WeekGrid routine={routine} templates={templates} instances={instances}
        pendingPlacement={{ weekday: 2, startMin: 600, durationMin: 120 }} />,
    )
    const outline = screen.getByTestId('placement-outline-2')
    // 10:00 is 2 slots after the 09:00 day start; 120 minutes spans 4 slots.
    expect(outline.style.top).toBe(`${2 * ROW_HEIGHT}px`)
    expect(outline.style.height).toBe(`${4 * ROW_HEIGHT}px`)
    // Only the targeted day carries an outline.
    expect(screen.queryByTestId('placement-outline-0')).not.toBeInTheDocument()
  })
})

describe('reading the week', () => {
  it('gives a block type in proportion to the time it covers', async () => {
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    const templates = await db.templates.toArray()
    const instances = (await db.instances.toArray()).filter((i) => i.deletedAt === null)
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)

    for (const instance of instances) {
      const block = screen.queryByTestId(`instance-${instance.id}`)
      if (!block) continue
      const expected = instance.durationMin <= 30 ? 'sm' : instance.durationMin >= 120 ? 'lg' : 'md'
      expect(block.className).toContain(`instance-block--${expected}`)
    }
  })
})

describe('the now chip', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('names the time in the gutter while now is on the board', async () => {
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    // 14:30 in the routine's own zone, comfortably inside a 09:00–00:30 day.
    vi.setSystemTime(new Date('2026-07-28T14:30:00+02:00'))

    render(<WeekGrid routine={{ ...routine, timezone: 'Europe/Prague' }} templates={[]} instances={[]} />)
    expect(screen.getByTestId('now-chip')).toHaveTextContent('14:30')
  })

  it('stays away when now falls outside the day', async () => {
    const routine = (await db.routines.toArray()).find((r) => r.isActive)!
    vi.setSystemTime(new Date('2026-07-28T04:00:00+02:00')) // before the day opens

    render(<WeekGrid routine={{ ...routine, timezone: 'Europe/Prague' }} templates={[]} instances={[]} />)
    expect(screen.queryByTestId('now-chip')).not.toBeInTheDocument()
  })
})

describe('drawing a drag', () => {
  const brusleRow = () => {
    const t = templates.find((x) => x.name === 'Brusle')!
    return instances.find((i) => i.templateId === t.id)!
  }
  const timeOf = (el: Element) => el.querySelector('.instance-block__time')?.textContent

  it('a drag in progress leaves the block in place and shows where it lands', () => {
    const b = brusleRow()
    render(<WeekGrid routine={routine} templates={templates} instances={instances}
      dragShift={{ ids: [b.id], dWeekday: -1, dStart: 60 }} />)
    const block = within(screen.getByTestId('day-column-6')).getByTestId(`instance-${b.id}`)
    expect(block).toHaveAttribute('data-dragging')
    expect(block.style.top).toBe(`${18 * ROW_HEIGHT}px`)
    expect(timeOf(block)).toBe('19:00–21:00')
  })

  it('a released drag draws the block at its target until the row arrives', () => {
    const b = brusleRow()
    render(<WeekGrid routine={routine} templates={templates} instances={instances}
      dragShift={{ ids: [b.id], dWeekday: -1, dStart: 0, settling: { [b.id]: { weekday: 5, startMin: b.startMin } } }} />)
    const block = within(screen.getByTestId('day-column-5')).getByTestId(`instance-${b.id}`)
    expect(block).not.toHaveAttribute('data-dragging')
  })

  it('a block already at its target is not shifted twice', () => {
    const b = brusleRow()
    const moved = instances.map((i) => (i.id === b.id ? { ...i, weekday: 5 as const } : i))
    render(<WeekGrid routine={routine} templates={templates} instances={moved}
      dragShift={{ ids: [b.id], dWeekday: -1, dStart: 0, settling: { [b.id]: { weekday: 5, startMin: b.startMin } } }} />)
    expect(within(screen.getByTestId('day-column-5')).getByTestId(`instance-${b.id}`)).toBeInTheDocument()
    expect(within(screen.getByTestId('day-column-4')).queryByTestId(`instance-${b.id}`)).toBeNull()
  })

  it('an Option-drag leaves the original in place and drags a stand-in', () => {
    const b = brusleRow()
    render(<WeekGrid routine={routine} templates={templates} instances={instances}
      dragShift={{ ids: [b.id], dWeekday: -1, dStart: 0, copy: true }} />)
    const sunday = screen.getByTestId('day-column-6')
    const original = within(sunday).getByTestId(`instance-${b.id}`)
    expect(original).not.toHaveAttribute('data-dragging')
    const standIn = sunday.querySelector<HTMLElement>(`[data-instance-id="copy:${b.id}"]`)!
    expect(standIn).toHaveAttribute('data-dragging')
    expect(standIn).toHaveAttribute('inert')
    expect(standIn).toHaveAttribute('aria-hidden', 'true')
    expect(standIn.style.top).toBe(original.style.top)
    expect(standIn.style.width).toBe(original.style.width)
    expect(standIn.style.left).toBe(original.style.left)
  })

  it('a stand-in gives way in the render its copy appears', () => {
    const b = brusleRow()
    const copy = { ...b, id: 'copy-real', weekday: 5 as const }
    render(<WeekGrid routine={routine} templates={templates} instances={[...instances, copy]}
      dragShift={{ ids: [b.id], dWeekday: -1, dStart: 0, copy: true, known: instances.map((i) => i.id),
        settling: { [b.id]: { weekday: 5, startMin: b.startMin } } }} />)
    expect(document.querySelector(`[data-instance-id="copy:${b.id}"]`)).toBeNull()
    expect(within(screen.getByTestId('day-column-5')).getByTestId('instance-copy-real')).toBeInTheDocument()
  })

  it('a released Option-drag draws the stand-in at the target', () => {
    const b = brusleRow()
    render(<WeekGrid routine={routine} templates={templates} instances={instances}
      dragShift={{ ids: [b.id], dWeekday: -1, dStart: 0, copy: true, settling: { [b.id]: { weekday: 5, startMin: b.startMin } } }} />)
    expect(within(screen.getByTestId('day-column-6')).getByTestId(`instance-${b.id}`)).toBeInTheDocument()
    const standIn = screen.getByTestId('day-column-5').querySelector(`[data-instance-id="copy:${b.id}"]`)
    expect(standIn).not.toBeNull()
    expect(standIn).not.toHaveAttribute('data-dragging')
  })
})
