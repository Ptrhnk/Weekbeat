import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { clearHistory, undo } from '@/data/history'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { SLOT } from '@/domain/time'
import type { Min, Weekday } from '@/domain/types'
import { ICON_CATEGORIES, searchIcons, suggestIcon, suggestIcons } from '@/ui/icons/icons'
import { NewTemplateDialog, SWATCHES, TemplateEditor } from './TemplateEditor'

/** The icon and colour live behind the badge; open it before picking either. */
async function openLook() {
  await userEvent.click(screen.getByRole('button', { name: 'Icon and colour' }))
}

async function workout() {
  return (await db.templates.toArray()).find((t) => t.name === 'Workout')!
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  clearHistory()
})

describe('TemplateEditor', () => {
  it('saves the name on Save, not before', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)

    const name = screen.getByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Bar hang')
    fireEvent.blur(name)
    expect((await db.templates.get(template.id))?.name).toBe('Workout')

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.name).toBe('Bar hang'))
    expect(screen.queryByRole('radiogroup', { name: 'Placed sessions' })).not.toBeInTheDocument()
  })

  it('discards the whole draft, writing nothing', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)

    await userEvent.clear(screen.getByLabelText('Name'))
    await userEvent.type(screen.getByLabelText('Name'), 'Bar hang')
    await openLook()
    await userEvent.click(screen.getByLabelText('colour #2563EB'))
    await userEvent.click(screen.getByRole('button', { name: 'icon run' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))

    const stored = await db.templates.get(template.id)
    expect(stored?.name).toBe('Workout')
    expect(stored?.color).toBe(template.color)
    expect(stored?.icon).toBe(template.icon)
    expect(onClose).toHaveBeenCalled()
  })

  it('abandons the draft on a click away, the same as Discard', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)
    await openLook()
    await userEvent.click(screen.getByLabelText('colour #2563EB'))

    // The listener is attached a tick after mount, so let that happen first.
    await new Promise((resolve) => setTimeout(resolve, 0))
    fireEvent.pointerDown(document.body)

    expect(onClose).toHaveBeenCalled()
    expect((await db.templates.get(template.id))?.color).toBe(template.color)
  })

  it('leaves Save and Discard disabled until something actually changes', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDisabled()

    await userEvent.click(screen.getByLabelText('colour #2563EB'))
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeEnabled()
  })

  it('always offers a way out, even with both actions dead', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes on Save', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)

    await userEvent.clear(screen.getByLabelText('Name'))
    await userEvent.type(screen.getByLabelText('Name'), 'Bar hang')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('switches category and saves the icon on Save', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    // piano lives in the Music & Art category, not the default (Workout's
    // dumbbell → Sport), so this also proves the tab switch.
    await userEvent.click(screen.getByRole('tab', { name: /music/i }))
    await userEvent.click(screen.getByRole('button', { name: 'icon piano' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.icon).toBe('piano'))
  })

  it('saves an icon picked from the set', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    // The grid shows icon names; pick one from the default (Sport) tab.
    await userEvent.click(screen.getByRole('button', { name: 'icon run' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.icon).toBe('run'))
  })

  it('opens on the category holding the current icon and labels it', async () => {
    const template = await workout() // icon 🤸, in Sport
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    const tab = screen.getByRole('tab', { name: /sport/i })
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(tab).toHaveAttribute('data-tip', 'Sport') // hover tooltip
    expect(screen.getByTestId('icon-category-label')).toHaveTextContent('Sport')
  })

  it('saves the colour on Save', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    await userEvent.click(screen.getByLabelText('colour #2563EB'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.color).toBe('#2563EB'))
  })

  it('prompts for duration propagation only on Save, not on every change', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    expect(screen.queryByRole('radiogroup', { name: 'Placed sessions' })).not.toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(await screen.findByRole('radiogroup', { name: 'Placed sessions' })).toBeInTheDocument()
    expect(screen.getByText('Workout is now 2h')).toBeInTheDocument()
    // Workout is placed twice in the seed, neither resized by hand: resizing
    // them all is the preselected answer, and there is no hand-resized question.
    expect(screen.getByRole('radio', { name: /resize all sessions/i })).toBeChecked()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resize 2 sessions' })).toBeInTheDocument()
  })

  it('applies a duration change without prompting when the template has no instances', async () => {
    const template = (await db.templates.toArray()).find((t) => t.name === 'Piano')! // unplaced in the seed
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })

    expect(screen.queryByRole('radiogroup', { name: 'Placed sessions' })).not.toBeInTheDocument()
    await waitFor(async () => {
      expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(90) // 60 + 30
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('saving a new name and length with nothing placed is one undo step', async () => {
    const template = (await db.templates.toArray()).find((t) => t.name === 'Piano')! // unplaced in the seed
    render(<TemplateEditor template={template} onClose={vi.fn()} />)

    const name = screen.getByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Keys')
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await waitFor(async () => {
      expect(await db.templates.get(template.id)).toMatchObject({ name: 'Keys', defaultDurationMin: 90 })
    })

    await undo()
    expect(await db.templates.get(template.id)).toMatchObject({ name: 'Piano', defaultDurationMin: 60 })
  })

  it('closes without prompting when the duration is unchanged', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(screen.queryByRole('radiogroup', { name: 'Placed sessions' })).not.toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })

  it('leaves a block resized by hand alone unless asked', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    await repo.resizeInstance(placed[0]!.id, 60) // customise one

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(await screen.findByRole('checkbox', { name: 'Also resize the 1 session you sized by hand' })).not.toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Resize 1 session' }))

    await waitFor(async () => {
      expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
      expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(60)
      expect((await db.instances.get(placed[1]!.id))?.durationMin).toBe(120)
    })
  })

  it('with every block sized by hand, offers to resize those instead of 0', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    for (const i of placed) await repo.resizeInstance(i.id, 60)

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(await screen.findByText('2 sessions · all sized by hand')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Resize 2 sessions' }))
    await waitFor(async () => {
      for (const i of placed) expect((await db.instances.get(i.id))?.durationMin).toBe(120)
    })
  })

  it('skips the question when every placed session already has the new length', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    for (const i of placed) await repo.resizeInstance(i.id, 120)
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(screen.queryByRole('radiogroup', { name: 'Placed sessions' })).not.toBeInTheDocument()
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
  })

  it('resizes the hand-sized block too when ticked', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    await repo.resizeInstance(placed[0]!.id, 60)

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await userEvent.click(await screen.findByRole('checkbox', { name: /sized by hand/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Resize 2 sessions' }))

    await waitFor(async () => {
      expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(120)
      expect((await db.instances.get(placed[1]!.id))?.durationMin).toBe(120)
    })
  })

  it('declines only the duration with "Keep"', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    const onClose = vi.fn()

    render(<TemplateEditor template={template} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await userEvent.click(await screen.findByRole('button', { name: 'Keep 1h30' }))

    expect(onClose).toHaveBeenCalled()
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(90)
    expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(90)
  })

  it('leaves placed blocks alone when keeping them as they are', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await userEvent.click(await screen.findByRole('radio', { name: /keep placed sessions/i }))
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(async () => expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120))
    expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(90)
  })

  it('no longer carries archive or delete buttons (those moved to the card)', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /archive/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  })
})

describe('TemplateEditor look picker', () => {
  it('keeps icon and colour behind the badge until it is pressed', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    expect(screen.queryByLabelText('colour #2563EB')).not.toBeInTheDocument()
    await openLook()
    expect(screen.getByLabelText('colour #2563EB')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Icon and colour' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('Escape closes the picker, not the editor', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)
    await openLook()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByLabelText('colour #2563EB')).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('finds an icon by search, in place of the category tabs', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search icons' }), 'pian')
    expect(screen.queryByRole('tab', { name: /sport/i })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'icon piano' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.icon).toBe('piano'))
  })

  it('suggests icons from the name', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await openLook()
    const suggested = screen.getByRole('group', { name: 'Suggested icons' })
    expect(within(suggested).getByRole('button', { name: 'icon dumbbell' })).toBeInTheDocument()
  })
})

describe('searchIcons and suggestIcons', () => {
  it('finds icons by their name or a keyword', () => {
    expect(searchIcons('pian')).toContain('piano')
    expect(searchIcons('coff')).toContain('coffee')
    expect(searchIcons('gym')).toContain('dumbbell')
    expect(searchIcons('  ')).toEqual([])
  })

  it('offers several icons for a name, the best guess first', () => {
    const icons = suggestIcons('Morning run')
    expect(icons[0]).toBe('run')
    expect(icons).toContain('sun')
    expect(new Set(icons).size).toBe(icons.length)
    expect(suggestIcons('')).toEqual([])
  })
})

describe('ICON_CATEGORIES', () => {
  it('has several non-empty categories and a large de-duplicated set', () => {
    expect(ICON_CATEGORIES.length).toBeGreaterThanOrEqual(5)
    for (const cat of ICON_CATEGORIES) {
      expect(cat.name).toBeTruthy()
      expect(cat.tab).toBeTruthy()
      expect(cat.icons.length).toBeGreaterThan(0)
    }
    const flat = ICON_CATEGORIES.flatMap((c) => c.icons)
    expect(flat.length).toBeGreaterThanOrEqual(100)
    expect(new Set(flat).size).toBe(flat.length) // no icon in two categories
  })

  it('carries no emoji \u2014 the set is glyph names only', () => {
    const emoji = /\p{Extended_Pictographic}/u
    for (const cat of ICON_CATEGORIES) {
      expect(emoji.test(cat.tab), `tab ${cat.tab}`).toBe(false)
      for (const name of cat.icons) expect(emoji.test(name), name).toBe(false)
    }
  })
})

describe('SWATCHES', () => {
  it('has no brown or gray tones and offers a broad choice', () => {
    expect(SWATCHES).not.toContain('#78350F') // the old brown
    for (const hex of SWATCHES) {
      const r = parseInt(hex.slice(1, 3), 16)
      const g = parseInt(hex.slice(3, 5), 16)
      const b = parseInt(hex.slice(5, 7), 16)
      const spread = Math.max(r, g, b) - Math.min(r, g, b)
      expect(spread, `${hex} is too gray`).toBeGreaterThan(40)
    }
    expect(SWATCHES.length).toBeGreaterThanOrEqual(20)
    expect(new Set(SWATCHES).size).toBe(SWATCHES.length)
  })
})

describe('suggestIcon', () => {
  it('maps common routine words to an icon', () => {
    expect(suggestIcon('lunch')).toBe('utensils')
    expect(suggestIcon('coffee')).toBe('coffee')
    expect(suggestIcon('money')).toBe('banknote')
  })

  it('matches an icon name by prefix as a fallback', () => {
    expect(suggestIcon('pian')).toBe('piano')
  })

  it('returns null for empty or unmatched text', () => {
    expect(suggestIcon('')).toBeNull()
    expect(suggestIcon('qwzx')).toBeNull()
  })
})

describe('NewTemplateDialog', () => {
  it('suggests an icon as the name is typed, and lets the user override it', async () => {
    render(<NewTemplateDialog onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Name'), 'coffee')
    expect(screen.getByRole('button', { name: 'icon coffee' })).toHaveAttribute('aria-pressed', 'true')

    // Picking one pins it: further typing no longer changes the icon.
    await userEvent.click(screen.getByRole('button', { name: 'icon utensils' }))
    await userEvent.type(screen.getByLabelText('Name'), ' break')
    expect(screen.getByRole('button', { name: 'icon utensils' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('creates a template with the chosen icon', async () => {
    render(<NewTemplateDialog onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Name'), 'Yoga')
    await userEvent.click(screen.getByRole('button', { name: 'icon yoga' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(async () => {
      const created = (await db.templates.toArray()).find((t) => t.name === 'Yoga')
      expect(created?.icon).toBe('yoga')
    })
  })

  it('opens on the name handed to it, icon already suggested', async () => {
    render(<NewTemplateDialog name="coffee" onClose={vi.fn()} />)
    expect(screen.getByLabelText('Name')).toHaveValue('coffee')
    expect(screen.getByRole('button', { name: 'icon coffee' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('creates with the chosen colour and duration preset', async () => {
    render(<NewTemplateDialog onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Name'), 'Swim')
    await userEvent.click(screen.getByLabelText('colour #2563EB'))
    await userEvent.click(screen.getByRole('button', { name: '2h' })) // 120 min preset
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(async () => {
      const created = (await db.templates.toArray()).find((t) => t.name === 'Swim')
      expect(created?.color).toBe('#2563EB')
      expect(created?.defaultDurationMin).toBe(120)
    })
  })
})

describe('scoping a duration change to one routine', () => {
  it('offers it, and leaves the other routine alone', async () => {
    const template = await workout()
    const here = (await db.routines.toArray()).find((r) => r.isActive)!
    // A second routine placing the same activity is what makes the scope matter.
    const other = await repo.createRoutine({ name: 'Winter' })
    const elsewhere = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })

    render(<TemplateEditor template={template} routineId={here.id} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await userEvent.click(await screen.findByRole('radio', { name: new RegExp(`only in ${here.name}`, 'i') }))
    await userEvent.click(screen.getByRole('button', { name: 'Resize 2 sessions' }))

    await waitFor(async () => {
      const mine = (await db.instances.toArray())
        .filter((i) => i.routineId === here.id && i.templateId === template.id)
      expect(mine.every((i) => i.durationMin === template.defaultDurationMin + SLOT)).toBe(true)
    })
    // The other week keeps the length it had, even though the activity is shared.
    expect((await db.instances.get(elsewhere.id))?.durationMin).toBe(elsewhere.durationMin)
    // The template default still moves — it is one activity.
    expect((await db.templates.get(template.id))?.defaultDurationMin)
      .toBe(template.defaultDurationMin + SLOT)
  })

  it('hides the option when every placement is already in this routine', async () => {
    const template = await workout()
    const here = (await db.routines.toArray()).find((r) => r.isActive)!

    render(<TemplateEditor template={template} routineId={here.id} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('radiogroup', { name: 'Placed sessions' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /only in/i })).not.toBeInTheDocument()
  })
})

describe('NewTemplateDialog colour', () => {
  it('starts on the colour the library uses least', async () => {
    const used = new Set((await db.templates.toArray()).filter((t) => !t.archived).map((t) => t.color.toLowerCase()))
    const expected = SWATCHES.find((s) => !used.has(s.toLowerCase()))!
    render(<NewTemplateDialog onClose={vi.fn()} />)
    await waitFor(() => expect(screen.getByLabelText(`colour ${expected}`)).toHaveAttribute('aria-pressed', 'true'))
  })

  it('keeps a colour the user picked', async () => {
    render(<NewTemplateDialog onClose={vi.fn()} />)
    await userEvent.click(screen.getByLabelText(`colour ${SWATCHES[3]}`))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByLabelText(`colour ${SWATCHES[3]}`)).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('TemplateEditor playbook', () => {
  it('saves a pasted playbook on Save, and Enter adds a line instead of saving', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)
    const box = screen.getByLabelText('Playbook')
    await userEvent.click(box)
    await userEvent.paste('## Level 1\n- Hot Ones')
    await userEvent.keyboard('{Enter}- Shark Tank')
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))!.playbook).toBe('## Level 1\n- Hot Ones\n- Shark Tank'))
  })
})
