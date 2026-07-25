import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { COLOR_CATEGORIES, MONO_CATEGORIES, suggestIcon } from '@/ui/icons/icons'
import { NewTemplateDialog, SWATCHES, TemplateEditor } from './TemplateEditor'

async function workout() {
  return (await db.templates.toArray()).find((t) => t.name === 'Workout')!
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('TemplateEditor', () => {
  it('saves the name on blur', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)

    const name = screen.getByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Bar hang')
    fireEvent.blur(name)

    await waitFor(async () => expect((await db.templates.get(template.id))?.name).toBe('Bar hang'))
    expect(screen.queryByText(/apply the new duration/i)).not.toBeInTheDocument()
  })

  it('blurs and saves the name when the panel itself is pressed', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    const name = screen.getByLabelText('Name')
    name.focus()
    await userEvent.clear(name)
    await userEvent.type(name, 'Bar hang')

    // Press the panel background (not the input): the field blurs and commits.
    fireEvent.pointerDown(screen.getByRole('dialog'))
    expect(document.activeElement).not.toBe(name)
    await waitFor(async () => expect((await db.templates.get(template.id))?.name).toBe('Bar hang'))
  })

  it('switches category and saves the icon on click, immediately', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    // 🎹 lives in the Music/Art category, not the default (Workout's dumbbell → Sport).
    await userEvent.click(screen.getByRole('tab', { name: /music/i }))
    await userEvent.click(screen.getByRole('button', { name: 'icon 🎹' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.icon).toBe('🎹'))
  })

  it('offers the monochrome (Lucide) set and saves a lucide-named icon', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} iconStyle="mono" onClose={vi.fn()} />)
    // Mono grid shows Lucide names; pick one from the default (Sport) tab.
    await userEvent.click(screen.getByRole('button', { name: 'icon dumbbell' }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.icon).toBe('dumbbell'))
  })

  it('opens on the category holding the current icon and labels it', async () => {
    const template = await workout() // icon 🤸, in Sport
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    const tab = screen.getByRole('tab', { name: /sport/i })
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(tab).toHaveAttribute('title', 'Sport') // hover tooltip
    expect(screen.getByTestId('icon-category-label')).toHaveTextContent('Sport')
  })

  it('saves the colour on swatch click, immediately', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByLabelText('colour #2563EB'))
    await waitFor(async () => expect((await db.templates.get(template.id))?.color).toBe('#2563EB'))
  })

  it('prompts for duration propagation only on close, not on every change', async () => {
    const template = await workout()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    expect(screen.queryByText(/apply the new duration/i)).not.toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(await screen.findByText(/apply the new duration/i)).toBeInTheDocument()
    // Workout is placed twice in the seed, neither customised.
    expect(screen.getByRole('button', { name: /all 2 instances/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /2 unmodified/i })).toBeInTheDocument()
  })

  it('applies a duration change without prompting when the template has no instances', async () => {
    const template = (await db.templates.toArray()).find((t) => t.name === 'Piano')! // unplaced in the seed
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })

    expect(screen.queryByText(/apply the new duration/i)).not.toBeInTheDocument()
    await waitFor(async () => {
      expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(90) // 60 + 30
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('closes without prompting when the duration is unchanged', async () => {
    const template = await workout()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(screen.queryByText(/apply the new duration/i)).not.toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })

  it('applies to unmodified instances only', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    await repo.resizeInstance(placed[0]!.id, 60) // customise one

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await userEvent.click(await screen.findByRole('button', { name: /1 unmodified/i }))

    await waitFor(async () => {
      expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
      expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(60)
      expect((await db.instances.get(placed[1]!.id))?.durationMin).toBe(120)
    })
  })

  it('leaves instances alone when choosing template only', async () => {
    const template = await workout()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }))
    await userEvent.click(screen.getByRole('button', { name: 'increase duration' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    await userEvent.click(await screen.findByRole('button', { name: /template only/i }))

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

describe('icon category sets', () => {
  for (const [label, cats] of [['color', COLOR_CATEGORIES], ['mono', MONO_CATEGORIES]] as const) {
    it(`${label} has several non-empty categories and a large de-duplicated set`, () => {
      expect(cats.length).toBeGreaterThanOrEqual(5)
      for (const cat of cats) {
        expect(cat.name).toBeTruthy()
        expect(cat.tab).toBeTruthy()
        expect(cat.icons.length).toBeGreaterThan(0)
      }
      const flat = cats.flatMap((c) => c.icons)
      expect(flat.length).toBeGreaterThanOrEqual(100)
      expect(new Set(flat).size).toBe(flat.length) // no icon in two categories
    })
  }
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
  it('maps common routine words to an icon in the active set', () => {
    expect(suggestIcon('lunch', 'mono')).toBe('utensils')
    expect(suggestIcon('lunch', 'color')).toBe('🍽️')
    expect(suggestIcon('coffee', 'mono')).toBe('coffee')
    expect(suggestIcon('money', 'mono')).toBe('banknote')
  })

  it('matches a Lucide name by prefix as a fallback', () => {
    expect(suggestIcon('pian', 'mono')).toBe('piano')
  })

  it('returns null for empty or unmatched text', () => {
    expect(suggestIcon('', 'mono')).toBeNull()
    expect(suggestIcon('qwzx', 'color')).toBeNull()
  })
})

describe('NewTemplateDialog', () => {
  it('suggests an icon as the name is typed, and lets the user override it', async () => {
    render(<NewTemplateDialog onClose={vi.fn()} />) // default colour style
    await userEvent.type(screen.getByLabelText('Name'), 'coffee')
    expect(screen.getByRole('button', { name: 'icon ☕' })).toHaveAttribute('aria-pressed', 'true')

    // Picking one pins it: further typing no longer changes the icon.
    await userEvent.click(screen.getByRole('button', { name: 'icon 🍽️' }))
    await userEvent.type(screen.getByLabelText('Name'), ' break')
    expect(screen.getByRole('button', { name: 'icon 🍽️' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('creates a template with the chosen icon', async () => {
    render(<NewTemplateDialog onClose={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Name'), 'Yoga')
    await userEvent.click(screen.getByRole('button', { name: 'icon 🧘' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(async () => {
      const created = (await db.templates.toArray()).find((t) => t.name === 'Yoga')
      expect(created?.icon).toBe('🧘')
    })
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
