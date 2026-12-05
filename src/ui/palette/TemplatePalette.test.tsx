import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import { clearHistory, getState } from '@/data/history'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import type { Instance, Routine, Template } from '@/domain/types'
import { TemplatePalette } from './TemplatePalette'

let templates: Template[]
let instances: Instance[]
let routine: Routine

beforeEach(async () => {
  localStorage.clear() // reset the persisted palette-collapsed flag between tests
  await db.delete()
  await db.open()
  await seedIfEmpty()
  clearHistory()
  // A toast left by the previous test would satisfy a wait for this one's.
  useUi.setState({ toast: null })
  templates = (await db.templates.toArray()).filter((t) => !t.archived)
  instances = await db.instances.toArray()
  routine = (await db.routines.toArray())[0]!
})

describe('TemplatePalette', () => {
  it('lists templates in their manual sort order', () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const cards = screen.getAllByTestId(/^template-card-/)
    // Seeded in array order, so sortIndex 0 is the wake-up block.
    expect(cards[0]).toHaveTextContent('Wake up')
  })

  it('shows each template duration in hours and minutes', () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getByText('3h')).toBeInTheDocument()      // Movie, 180
    expect(screen.getByText('1h30')).toBeInTheDocument()    // Workout, 90
    expect(screen.getAllByText('30m').length).toBeGreaterThan(0)
  })

  it('calls onEdit with the template id when a card is activated', async () => {
    const onEdit = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={onEdit} onNew={vi.fn()} />)
    const piano = templates.find((t) => t.name === 'Piano')!
    await userEvent.click(screen.getByTestId(`template-card-${piano.id}`))
    expect(onEdit).toHaveBeenCalledWith(piano.id)
  })

  it('calls onNew from the new-template button', async () => {
    const onNew = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={onNew} />)
    await userEvent.click(screen.getByRole('button', { name: /new activity/i }))
    expect(onNew).toHaveBeenCalled()
  })

  it('collapses to icon and length, keeping names for the fade but hidden from assistive tech', () => {
    const { container, rerender } = render(
      <TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />,
    )
    expect(screen.getByText('Piano')).toBeInTheDocument()

    // Collapse is controlled by the parent (the caret lives in the App divider).
    rerender(<TemplatePalette templates={templates} instances={instances} collapsed onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(container.querySelector('.palette--collapsed')).toBeTruthy()
    // Still rendered, so it can fade out as the column narrows; CSS hides it.
    expect(screen.getByText('Piano')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getAllByText('1h').length).toBeGreaterThan(0) // durations still shown
  })

  /** Right-click a card and return its menu. */
  async function openMenu(name: string) {
    const card = screen.getByTestId(
      `template-card-${templates.find((t) => t.name === name)!.id}`,
    )
    fireEvent.contextMenu(card, { clientX: 40, clientY: 40 })
    return screen.getByRole('menu', { name: `Actions for ${name}` })
  }

  it('archives from the context menu, no questions asked', async () => {
    const piano = templates.find((t) => t.name === 'Piano')!
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)

    const menu = await openMenu('Piano')
    // Archiving is reversible, so it just happens.
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Archive' }))
    await waitFor(async () => expect((await db.templates.get(piano.id))?.archived).toBe(true))
  })

  it('deletes only after confirming, and says what goes with it', async () => {
    const book = templates.find((t) => t.name === 'Book')!
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)

    await userEvent.click(within(await openMenu('Book')).getByRole('menuitem', { name: 'Delete' }))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Book'))
    expect((await db.templates.get(book.id))?.deletedAt).toBeNull()

    confirm.mockReturnValue(true)
    await userEvent.click(within(await openMenu('Book')).getByRole('menuitem', { name: 'Delete' }))
    await waitFor(async () => expect((await db.templates.get(book.id))?.deletedAt).not.toBeNull())
  })

  it('counts the placements it is about to remove', async () => {
    // Work is placed many times in the seed; the confirm has to say so.
    const work = templates.find((t) => t.name === 'Work')!
    const placements = instances.filter((i) => i.templateId === work.id).length
    expect(placements).toBeGreaterThan(1)

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)

    await userEvent.click(within(await openMenu('Work')).getByRole('menuitem', { name: 'Delete' }))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining(`placed ${placements} times`))
  })

  it('pushes the activity duration onto every instance from the menu', async () => {
    const work = templates.find((t) => t.name === 'Work')!
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)

    const menu = await openMenu('Work')
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Set every instance to/ }))

    await waitFor(async () => {
      const placed = (await db.instances.toArray())
        .filter((i) => i.templateId === work.id && i.deletedAt === null)
      expect(placed.length).toBeGreaterThan(1)
      expect(placed.every((i) => i.durationMin === work.defaultDurationMin)).toBe(true)
    })
  })

  it('offers the routine-scoped propagation only when a routine is open', async () => {
    const { unmount } = render(
      <TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />,
    )
    expect(within(await openMenu('Work')).queryByRole('menuitem', { name: /this routine/i }))
      .not.toBeInTheDocument()
    unmount()

    render(
      <TemplatePalette
        templates={templates} instances={instances} routineId={routine.id}
        onEdit={vi.fn()} onNew={vi.fn()}
      />,
    )
    expect(within(await openMenu('Work')).getByRole('menuitem', { name: /this routine/i }))
      .toBeInTheDocument()
  })

  it('filters archived templates out of its main list even when passed them', async () => {
    const beach = templates.find((t) => t.name === 'Beach')!
    await repo.updateTemplate(beach.id, { archived: true })
    const withArchived = (await db.templates.toArray()).filter((t) => t.deletedAt === null)

    render(<TemplatePalette templates={withArchived} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(screen.queryByTestId(`template-card-${beach.id}`)).not.toBeInTheDocument()
  })

  it('reveals archived templates behind a toggle and unarchives them', async () => {
    const beach = templates.find((t) => t.name === 'Beach')!
    await repo.updateTemplate(beach.id, { archived: true })
    const visible = templates.filter((t) => t.id !== beach.id)

    render(<TemplatePalette templates={visible} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(screen.queryByText('Beach')).not.toBeInTheDocument()

    // `findByRole`, not `getByRole`: the archived list comes from a live query that
    // returns undefined on the first synchronous render, so the toggle does not
    // exist yet at the instant `render` returns.
    await userEvent.click(await screen.findByRole('button', { name: /archived/i }))
    await userEvent.click(await screen.findByRole('button', { name: /unarchive beach/i }))

    await waitFor(async () => expect((await db.templates.get(beach.id))?.archived).toBe(false))
  })
})

describe('TemplatePalette selection', () => {
  const card = (name: string) =>
    screen.getByText(name).closest('.template-card') as HTMLElement

  beforeEach(() => useUi.setState({ templateSelection: [], templateAnchorId: null }))

  it('adds one at a time with Cmd/Ctrl', async () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)

    fireEvent.click(card('Piano'), { ctrlKey: true })
    fireEvent.click(card('Book'), { ctrlKey: true })
    expect(useUi.getState().templateSelection).toHaveLength(2)

    // …and removes one that is already in.
    fireEvent.click(card('Book'), { ctrlKey: true })
    expect(useUi.getState().templateSelection).toHaveLength(1)
  })

  it('hiding the list drops its selection, so Backspace cannot delete what is out of sight', () => {
    const { rerender } = render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    fireEvent.click(card('Piano'), { ctrlKey: true })
    expect(useUi.getState().templateSelection).toHaveLength(1)
    rerender(<TemplatePalette templates={templates} instances={instances} collapsed hidden onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(useUi.getState().templateSelection).toHaveLength(0)
  })

  it('takes the run between two with Shift', async () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const names = screen.getAllByTestId(/^template-card-/).map((el) => el.textContent ?? '')

    fireEvent.click(screen.getAllByTestId(/^template-card-/)[0]!, { ctrlKey: true })
    fireEvent.click(screen.getAllByTestId(/^template-card-/)[3]!, { shiftKey: true })

    expect(useUi.getState().templateSelection).toHaveLength(4)
    expect(names.length).toBeGreaterThan(3)
  })

  it('drops the selection on a plain click, which opens the editor instead', async () => {
    const onEdit = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={onEdit} onNew={vi.fn()} />)

    fireEvent.click(card('Piano'), { ctrlKey: true })
    expect(useUi.getState().templateSelection).toHaveLength(1)

    await userEvent.click(card('Book'))
    expect(useUi.getState().templateSelection).toEqual([])
    expect(onEdit).toHaveBeenCalled()
  })

  it('a plain click starts a Shift run', async () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const cards = screen.getAllByTestId(/^template-card-/)

    fireEvent.click(cards[0]!)
    fireEvent.click(cards[3]!, { shiftKey: true })

    expect(useUi.getState().templateSelection).toHaveLength(4)
  })

  it('deletes the selection from a visible button', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)

    fireEvent.click(card('Piano'), { ctrlKey: true })
    fireEvent.click(card('Book'), { ctrlKey: true })
    await userEvent.click(screen.getByRole('button', { name: 'Delete 2 selected' }))

    await waitFor(async () => {
      const gone = (await db.templates.toArray()).filter((t) => t.deletedAt !== null).map((t) => t.name)
      expect(gone.sort()).toEqual(['Book', 'Piano'])
    })
    expect(useUi.getState().templateSelection).toEqual([])
  })

  it("deleting the selection is one undo step, and the toast's Undo takes that same step back", async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const live = async () => (await db.templates.toArray()).filter((t) => t.deletedAt === null).map((t) => t.name)

    fireEvent.click(card('Piano'), { ctrlKey: true })
    fireEvent.click(card('Book'), { ctrlKey: true })
    await userEvent.click(screen.getByRole('button', { name: 'Delete 2 selected' }))
    await waitFor(() => expect(useUi.getState().toast?.message).toBe('Deleted 2 activities'))
    expect(getState().undoLabel).toBe('Delete activity')

    await act(async () => { await useUi.getState().toast!.action!.run() })
    expect(await live()).toEqual(expect.arrayContaining(['Piano', 'Book']))
    // The same step went to redo; nothing new was recorded for Cmd+Z to re-delete.
    expect(getState()).toMatchObject({ undoLabel: null, redoLabel: 'Delete activity' })
  })

  it('recolors the selection with distinct colours, and Undo restores them', async () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const original = async () => Object.fromEntries((await db.templates.toArray()).map((t) => [t.name, t.color]))
    const before = await original()

    fireEvent.click(card('Piano'), { ctrlKey: true })
    fireEvent.click(card('Book'), { ctrlKey: true })
    await userEvent.click(screen.getByRole('button', { name: 'Recolor 2 selected' }))

    await waitFor(async () => {
      const after = await original()
      expect(after['Piano']).not.toBe(after['Book'])
      expect(useUi.getState().toast?.message).toBe('Recolored 2 activities')
    })
    // Kept, so pressing again tries another mix.
    expect(useUi.getState().templateSelection).toHaveLength(2)

    await act(async () => { await useUi.getState().toast!.action!.run() })
    const restored = await original()
    expect([restored['Piano'], restored['Book']]).toEqual([before['Piano'], before['Book']])
  })

  it('drops the selection on a press outside any card', async () => {
    render(
      <div>
        <TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />
        <button type="button">elsewhere</button>
      </div>,
    )

    fireEvent.click(card('Piano'), { ctrlKey: true })
    expect(useUi.getState().templateSelection).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }))
    expect(useUi.getState().templateSelection).toEqual([])
  })
})
