import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import { SEASON_LABELS, currentSeason } from '@/domain/season'
import * as repo from '@/data/repo'
import { seedIfEmpty } from '@/data/seed'
import type { Routine, Template } from '@/domain/types'
import { RoutineOverview } from './RoutineOverview'

let routines: Routine[]
let templates: Template[]
let active: Routine

beforeEach(async () => {
  localStorage.clear()
  await db.delete()
  await db.open()
  await seedIfEmpty()
  await repo.createRoutine({ name: 'Winter' })
  // The seed makes "Summer 2026" active; createRoutine flips that to the new one.
  active = (await db.routines.toArray()).find((r) => r.isActive)!
  routines = await db.routines.toArray()
  templates = await db.templates.toArray()
})

function renderOverview(props: Partial<Parameters<typeof RoutineOverview>[0]> = {}) {
  return render(
    <RoutineOverview
      routines={routines}
      activeId={active.id}
      templates={templates}
      onClose={vi.fn()}
      onNew={vi.fn()}
      {...props}
    />,
  )
}

describe('importing a routine file', () => {
  /** Stands in for the OS file picker: hands the input a File and fires change. */
  async function pick(text: string) {
    const input = screen.getByLabelText('Import routine') as HTMLInputElement
    await userEvent.upload(input, new File([text], 'week.weekbeat.json', { type: 'application/json' }))
  }

  const file = JSON.stringify({
    format: 'weekbeat.routine',
    version: 1,
    routine: { name: 'Imported week' },
    activities: [{ name: 'Run' }],
    placements: [{ activity: 0, weekday: 0, startMin: 540, durationMin: 30 }],
  })

  it('adds the routine, switches to it and closes', async () => {
    const onClose = vi.fn()
    renderOverview({ onClose })
    await pick(file)

    await waitFor(async () => {
      const added = (await db.routines.toArray()).find((r) => r.name === 'Imported week')
      expect(added?.isActive).toBe(true)
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('says what a bad file was, and adds nothing', async () => {
    const before = await db.routines.count()
    renderOverview()
    await pick('this is not json')

    // The toast itself lives at the app root; the overview only raises it.
    await waitFor(() => expect(useUi.getState().toast?.message).toMatch(/not JSON/))
    expect(await db.routines.count()).toBe(before)
  })
})

describe('RoutineOverview', () => {
  it('shows a tile per routine and marks the active one', async () => {
    renderOverview()
    expect(await screen.findByRole('button', { name: 'Summer 2026' })).toBeInTheDocument()
    const winter = screen.getByRole('button', { name: 'Winter' })
    expect(winter).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'Summer 2026' })).not.toHaveAttribute('aria-current')
  })

  it("draws each routine's own week, so tiles are told apart by shape", async () => {
    const { container } = renderOverview()
    // The seeded routine has instances; the fresh Winter one has none.
    await waitFor(() => {
      expect(container.querySelectorAll('.routine-thumb__block').length).toBeGreaterThan(0)
    })
    const winter = screen.getByRole('button', { name: 'Winter' })
    expect(within(winter).getByText('Empty week')).toBeInTheDocument()
    expect(winter.querySelectorAll('.routine-thumb__block')).toHaveLength(0)
  })

  it('counts the activities placed in each routine', async () => {
    renderOverview()
    const tile = screen.getByRole('button', { name: 'Summer 2026' })
    await waitFor(() => expect(within(tile).getByText(/66 activities/)).toBeInTheDocument())
    expect(within(screen.getByRole('button', { name: 'Winter' })).getByText(/0 activities/)).toBeInTheDocument()
  })

  it('activates the picked routine and closes', async () => {
    const onClose = vi.fn()
    renderOverview({ onClose })
    const other = routines.find((r) => !r.isActive)!

    await userEvent.click(screen.getByRole('button', { name: other.name }))

    await waitFor(async () => expect((await db.routines.get(other.id))?.isActive).toBe(true))
    expect(onClose).toHaveBeenCalled()
  })

  it('duplicates a routine from its tile, leaving the overview open', async () => {
    const onClose = vi.fn()
    renderOverview({ onClose })

    await userEvent.click(screen.getByRole('button', { name: 'duplicate Summer 2026' }))

    await waitFor(async () => {
      const copy = (await db.routines.toArray()).find((r) => r.name === 'Summer 2026 copy')
      expect(copy).toBeDefined()
      // `duplicateRoutine` activates the copy, exactly as the bar's Duplicate
      // button does; the overview just stays open so the new tile is visible.
      expect(copy!.isActive).toBe(true)
      const copied = await db.instances.where('routineId').equals(copy!.id).count()
      expect(copied).toBe(66)
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('deletes a routine only after confirmation', async () => {
    renderOverview()
    const target = routines.find((r) => r.name === 'Summer 2026')!

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await userEvent.click(screen.getByRole('button', { name: 'delete Summer 2026' }))
    expect((await db.routines.get(target.id))?.deletedAt).toBeNull()

    confirm.mockReturnValue(true)
    await userEvent.click(screen.getByRole('button', { name: 'delete Summer 2026' }))
    await waitFor(async () => expect((await db.routines.get(target.id))?.deletedAt).not.toBeNull())
  })

  it('hides delete on the last remaining routine', () => {
    const only = routines.find((r) => r.name === 'Winter')!
    render(
      <RoutineOverview
        routines={[only]}
        activeId={only.id}
        templates={templates}
        onClose={vi.fn()}
        onNew={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /^delete / })).not.toBeInTheDocument()
  })

  it('closes on Escape and on the backdrop, but not on the panel', async () => {
    const onClose = vi.fn()
    const { container } = renderOverview({ onClose })

    await userEvent.click(screen.getByRole('dialog', { name: 'Routines' }))
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)

    await userEvent.click(container.querySelector('.routine-overview')!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('has no + New in the header: the tile under the current season is the way in', () => {
    renderOverview()
    expect(screen.queryByRole('button', { name: '+ New' })).not.toBeInTheDocument()
  })
})

describe('RoutineOverview sorting', () => {
  // Section order follows the calendar, so the clock is pinned to a summer date
  // rather than letting these assertions flip in October.
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-07-26T12:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  /** Tile names in the order they are laid out. */
  function tileOrder(): string[] {
    return Array.from(document.querySelectorAll('.routine-tile__name')).map((el) => el.textContent ?? '')
  }

  beforeEach(() => {
    // Both in one season, so the sort decides the order rather than the season
    // split. "Winter" was created after the seeded routine, and opened last.
    routines = routines.map((r) =>
      r.name === 'Summer 2026'
        ? { ...r, season: 'winter' as const, createdAt: 100, lastUsedAt: 100 }
        : { ...r, season: 'winter' as const, createdAt: 200, lastUsedAt: 200 },
    )
    active = routines.find((r) => r.name === 'Winter')!
  })

  it('starts on newest first', async () => {
    renderOverview()
    expect(screen.getByRole('button', { name: 'Newest' })).toHaveAttribute('aria-pressed', 'true')
    expect(tileOrder()).toEqual(['Winter', 'Summer 2026'])
  })

  it('reorders the tiles when another mode is picked', async () => {
    renderOverview()

    await userEvent.click(screen.getByRole('button', { name: 'Name' }))
    expect(tileOrder()).toEqual(['Summer 2026', 'Winter'])

    await userEvent.click(screen.getByRole('button', { name: 'Last used' }))
    expect(tileOrder()).toEqual(['Winter', 'Summer 2026'])
  })

  it('remembers the mode across openings', async () => {
    const first = renderOverview()
    await userEvent.click(screen.getByRole('button', { name: 'Name' }))
    first.unmount()

    renderOverview()
    expect(screen.getByRole('button', { name: 'Name' })).toHaveAttribute('aria-pressed', 'true')
    expect(tileOrder()).toEqual(['Summer 2026', 'Winter'])
  })

  it('falls back to newest when the stored mode is one this build does not offer', () => {
    localStorage.setItem('calendizer:routineSort', 'by-vibes')
    renderOverview()
    expect(screen.getByRole('button', { name: 'Newest' })).toHaveAttribute('aria-pressed', 'true')
    expect(tileOrder()).toEqual(['Winter', 'Summer 2026'])
  })

  it('sections the tiles by season, summer first', () => {
    routines = [
      { ...routines[0]!, name: 'Beach', season: 'summer', createdAt: 100 },
      { ...routines[1]!, name: 'Ski', season: 'winter', createdAt: 200 },
    ]
    renderOverview()

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Summer', 'Winter'])
    // Ski is the newer routine, so a flat newest-first list would put it on top;
    // the season split has to win over the sort.
    expect(tileOrder()).toEqual(['Beach', 'Ski'])
  })

  it('keeps both headings even when every routine is in one season', () => {
    // This is the state every existing library is in right after the v6
    // backfill, and it must still read as two sections.
    const other = currentSeason() === 'summer' ? 'winter' : 'summer'
    routines = routines.map((r) => ({ ...r, season: other }))
    renderOverview()

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Summer', 'Winter'])
    // Everything sits in the other season, so the empty section is the one you
    // are in — and that one offers the tile rather than a sentence.
    expect(screen.queryByText(/No .* routines yet\./)).not.toBeInTheDocument()
    expect(screen.getByRole('button', {
      name: `New ${SEASON_LABELS[currentSeason()].toLowerCase()} routine`,
    })).toBeInTheDocument()
    expect(tileOrder()).toEqual(['Winter', 'Summer 2026'])
  })

  it('offers a new-routine tile under the season you are in, and only there', async () => {
    const onNew = vi.fn()
    renderOverview({ onNew })

    const label = `New ${SEASON_LABELS[currentSeason()].toLowerCase()} routine`
    const other = currentSeason() === 'summer' ? 'winter' : 'summer'
    expect(screen.queryByRole('button', { name: `New ${SEASON_LABELS[other].toLowerCase()} routine` }))
      .not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: label }))
    expect(onNew).toHaveBeenCalled()
  })

  it('files a routine with no season under winter', () => {
    routines = [
      { ...routines[0]!, name: 'Legacy', season: undefined },
      { ...routines[1]!, name: 'Beach', season: 'summer' },
    ]
    renderOverview()
    const [summer, winter] = screen.getAllByRole('heading', { level: 3 })
    expect(summer).toHaveTextContent('Summer')
    expect(winter).toHaveTextContent('Winter')
    expect(tileOrder()).toEqual(['Beach', 'Legacy'])
  })
})

describe('Copy for Claude', () => {
  let writeText: ReturnType<typeof vi.fn>

  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
  })

  /** The Copy for Claude group's button for one part. */
  const copyButton = (name: string) =>
    within(screen.getByRole('group', { name: 'Copy for Claude' })).getByRole('button', { name })

  it('copies rules and routine together from Both', async () => {
    renderOverview()
    const live = templates.find((t) => !t.archived && t.deletedAt === null)!
    await userEvent.click(copyButton('Both'))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const copied = writeText.mock.calls[0]![0] as string
    expect(copied).toContain(`Routine: ${active.name}`)
    expect(copied).toContain(live.name)
    expect(copied).toContain('Rules for that answer')
    await waitFor(() => expect(useUi.getState().toast?.message).toMatch(/copied rules and routine/i))
  })

  it('copies only the routine from Routine', async () => {
    renderOverview()
    await userEvent.click(copyButton('Routine'))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const copied = writeText.mock.calls[0]![0] as string
    expect(copied).toContain(`Routine: ${active.name}`)
    expect(copied).not.toContain('Rules for that answer')
    await waitFor(() => expect(useUi.getState().toast?.message).toMatch(/copied routine/i))
  })

  it('copies only the rules from Rules', async () => {
    renderOverview()
    await userEvent.click(copyButton('Rules'))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const copied = writeText.mock.calls[0]![0] as string
    expect(copied).toContain('Rules for that answer')
    expect(copied).not.toContain(`Routine: ${active.name}`)
  })

  it('survives a clipboard the browser refuses', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    renderOverview()
    await userEvent.click(copyButton('Both'))
    await waitFor(() => expect(useUi.getState().toast?.message).toMatch(/couldn.t copy/i))
  })
})

describe('Paste from Claude', () => {
  it('opens the paste dialog and closes the overview once the routine exists', async () => {
    const onClose = vi.fn()
    renderOverview({ onClose })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Paste from Claude' }))
    const dialog = screen.getByRole('dialog', { name: 'Paste from Claude' })
    // Mounted outside the overview, whose backdrop-filter would otherwise make
    // the dialog's fixed overlay scroll with the overview's content.
    expect(dialog.closest('.routine-overview')).toBeNull()
    await user.click(within(dialog).getByLabelText("Claude's reply"))
    await user.paste('Routine: Pasted\nMon\n07:00-08:00 Workout')
    await user.click(within(dialog).getByRole('button', { name: 'Create routine' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })
})

describe('Paste from Claude backdrop', () => {
  it("closes only the dialog when its own backdrop is pressed", async () => {
    const onClose = vi.fn()
    renderOverview({ onClose })
    await userEvent.click(screen.getByRole('button', { name: 'Paste from Claude' }))
    const overlay = document.querySelector('.paste-routine__overlay')!
    fireEvent.pointerDown(overlay)
    expect(screen.queryByRole('dialog', { name: 'Paste from Claude' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })
})
