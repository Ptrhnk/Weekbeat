import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { flushPromises, motionHarness } from '@/ui/motion/motionHarness'
import { InstancePopover } from './InstancePopover'
import { SWATCHES } from '@/ui/palette/TemplateEditor'

async function brusle() {
  const template = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
  const instance = (await db.instances.toArray()).find((i) => i.templateId === template.id)!
  return { template, instance }
}

/** Placed at its template's own length, so nothing is customised yet. */
async function serralves() {
  const template = (await db.templates.toArray()).find((t) => t.name === 'Serralves')!
  const instance = (await db.instances.toArray()).find((i) => i.templateId === template.id)!
  return { template, instance }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

// A panel closed mid-edit saves its note on unmount. Unmount here and let that
// write land, or it hits the database the next test is busy resetting.
afterEach(async () => {
  cleanup()
  await new Promise((r) => setTimeout(r, 20))
})

describe('InstancePopover motion', () => {
  let harness: ReturnType<typeof motionHarness>
  beforeEach(() => { harness = motionHarness() })
  afterEach(async () => {
    harness.transitions.forEach((t) => act(() => t.finish()))
    await flushPromises()
    harness.restore()
  })

  it('the larger view reshapes through a look morph', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    expect(document.documentElement.dataset.vt).toBe('look')
    expect(document.querySelector('.popover--expanded')).toBeNull()
    act(() => harness.transitions[0]!.run())
    expect(document.querySelector('.popover--expanded')).toBeInTheDocument()
  })

  it('edit activity and back each reshape through a look morph', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit activity' }))
    expect(document.documentElement.dataset.vt).toBe('look')
    act(() => harness.transitions[0]!.run())
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(harness.transitions).toHaveLength(2)
    expect(document.documentElement.dataset.vt).toBe('look')
    act(() => harness.transitions[1]!.run())
    expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull()
  })

  it('renders no backdrop of its own', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    act(() => harness.transitions[0]!.run())
    expect(document.querySelector('.modal-backdrop')).toBeNull()
  })
})

describe('InstancePopover', () => {
  it('shows the template name and the current placement', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.getByText('Brusle')).toBeInTheDocument()
    expect(screen.getByText(/Ne 18:00–20:00/)).toBeInTheDocument()
  })

  it('holds no move or duration controls (that is what dragging is for)', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.queryByText('+30m')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /earlier/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /later/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Day')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /pin/i })).not.toBeInTheDocument()
  })

  it('offers reset only once the duration is customised', async () => {
    const { instance, template } = await serralves()
    const { rerender } = render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: /reset/i })).not.toBeInTheDocument()

    await repo.resizeInstance(instance.id, 90)
    const updated = (await db.instances.get(instance.id))!
    rerender(<InstancePopover instance={updated} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /reset/i }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.durationMin).toBe(60)
    })
  })

  it('repeats the instance across every day', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /repeat every day/i }))
    await waitFor(async () => {
      const rows = (await db.instances.toArray()).filter((i) => i.deletedAt === null && i.templateId === template.id)
      expect(new Set(rows.map((i) => i.weekday)).size).toBe(7)
    })
  })

  it('editing the activity turns the panel header into the editor, with the badge shown once', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    expect(screen.getAllByRole('button', { name: 'Icon and colour' })).toHaveLength(1)
    expect(document.querySelectorAll('.panel__badge')).toHaveLength(0)
    expect(screen.getByLabelText('Name')).toHaveValue(template.name)
    expect(screen.getByText(`· every ${template.name} session`)).toBeInTheDocument()
    // The block's own note stays editable beside the activity's playbook.
    expect(screen.getByRole('button', { name: 'Write a note for this session' })).toBeInTheDocument()
  })

  it('previews the draft before anything is saved', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    const other = SWATCHES.find((c) => c.toLowerCase() !== template.color.toLowerCase())!
    await userEvent.click(screen.getByRole('button', { name: 'Icon and colour' }))
    await userEvent.click(screen.getByRole('button', { name: `colour ${other}` }))
    expect(screen.getByRole('dialog', { name: `${template.name} options` }).style.getPropertyValue('--c')).toBe(other)
    // Not saved yet: picking a colour to see it is not a decision.
    expect((await db.templates.get(template.id))!.color).toBe(template.color)
  })

  it('Save writes the activity and goes back to the card', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    const other = SWATCHES.find((c) => c.toLowerCase() !== template.color.toLowerCase())!
    await userEvent.click(screen.getByRole('button', { name: 'Icon and colour' }))
    await userEvent.click(screen.getByRole('button', { name: `colour ${other}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.templates.get(template.id))!.color).toBe(other))
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
  })

  it('Discard drops the draft and goes back to the card', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    const other = SWATCHES.find((c) => c.toLowerCase() !== template.color.toLowerCase())!
    await userEvent.click(screen.getByRole('button', { name: 'Icon and colour' }))
    await userEvent.click(screen.getByRole('button', { name: `colour ${other}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog').style.getPropertyValue('--c')).toBe(template.color)
    expect((await db.templates.get(template.id))!.color).toBe(template.color)
  })

  it('sets the default length from the header menu, then asks about placed blocks', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    await userEvent.click(screen.getByRole('button', { name: /^Default length/ }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: '3h' }))
    expect(screen.getByRole('button', { name: 'Default length 3h' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    // Opened from a block, that block is its own question. Brusle is placed
    // once, so there are no other blocks to ask about.
    expect(await screen.findByRole('checkbox', { name: /This session/ })).toBeChecked()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })

  it('asks about the open block on its own, even when it was sized by hand', async () => {
    const { instance, template } = await serralves()
    await repo.resizeInstance(instance.id, instance.durationMin + 30)
    const sized = (await db.instances.get(instance.id))!
    render(<InstancePopover instance={sized} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    await userEvent.click(screen.getByRole('button', { name: /^Default length/ }))
    const next = template.defaultDurationMin === 180 ? '2h' : '3h'
    await userEvent.click(screen.getByRole('menuitemradio', { name: next }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    const thisBlock = await screen.findByRole('checkbox', { name: /This session/ })
    expect(thisBlock).toBeChecked()
    expect(screen.queryByText(/^0 sessions/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Resize/ }))
    const want = next === '3h' ? 180 : 120
    await waitFor(async () => expect((await db.instances.get(instance.id))!.durationMin).toBe(want))
  })

  it('Escape folds the length menu away and leaves the panel open', async () => {
    const { instance, template } = await brusle()
    const onKeyDown = vi.fn()
    document.addEventListener('keydown', onKeyDown)
    render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    await userEvent.click(screen.getByRole('button', { name: /^Default length/ }))
    await userEvent.keyboard('{Escape}')
    document.removeEventListener('keydown', onKeyDown)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    // App closes panels on a document-level Escape; this one must not reach it.
    expect(onKeyDown).not.toHaveBeenCalled()
  })

  it('opens the note for editing when it is clicked, but not from a link', async () => {
    const { instance, template } = await brusle()
    await repo.setInstanceNote(instance.id, 'See https://example.com today')
    const noted = (await db.instances.get(instance.id))!
    render(<InstancePopover instance={noted} template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('link', { name: 'https://example.com' }))
    expect(screen.queryByRole('textbox', { name: 'Note' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByText(/today/))
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('See https://example.com today')
  })

  it('tells the app when it covers the week, so the block shortcuts step aside', async () => {
    const { instance, template } = await brusle()
    const { unmount } = render(<InstancePopover instance={instance} template={template} onClose={vi.fn()} />)
    expect(useUi.getState().panelModal).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    expect(useUi.getState().panelModal).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Smaller view' }))
    expect(useUi.getState().panelModal).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: /edit activity/i }))
    expect(useUi.getState().panelModal).toBe(true)
    unmount()
    expect(useUi.getState().panelModal).toBe(false)
  })

  it('removes and closes', async () => {
    const { instance, template } = await brusle()
    const onClose = vi.fn()
    render(<InstancePopover instance={instance} template={template} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.deletedAt).toBeGreaterThan(0)
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('closes on the × control', async () => {
    const { instance, template } = await brusle()
    const onClose = vi.fn()
    render(<InstancePopover instance={instance} template={template} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('InstancePopover header', () => {
  it('shows the activity in its own colour, like its block on the grid', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    const panel = screen.getByRole('dialog')
    expect(panel.style.getPropertyValue('--c')).toBe(template.color)
  })
})

describe('InstancePopover playbook', () => {
  it("shows the activity's playbook, formatted, below the block's own note", async () => {
    const { instance, template } = await brusle()
    render(
      <InstancePopover
        instance={{ ...instance, note: 'Tue: Hot Ones ep. 3' }}
        template={{ ...template, playbook: '## Level 1\n- Hot Ones\n- Shark Tank' }}
        onClose={() => {}}
      />,
    )
    const playbook = screen.getByRole('region', { name: 'Playbook' })
    expect(within(playbook).getByRole('heading', { name: 'Level 1' })).toBeInTheDocument()
    expect(within(playbook).getAllByRole('listitem')).toHaveLength(2)
    const note = screen.getByText('Tue: Hot Ones ep. 3')
    expect(playbook.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('ticks a checklist item into the playbook, for every block of the activity', async () => {
    const { instance, template } = await brusle()
    const playbook = '## Topics\n- [ ] Crossovers\n- [x] Stopping'
    await repo.updateTemplate(template.id, { playbook })
    render(<InstancePopover instance={instance} template={{ ...template, playbook }} onClose={() => {}} />)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Crossovers' }))
    await waitFor(async () => expect((await db.templates.get(template.id))!.playbook)
      .toBe('## Topics\n- [x] Crossovers\n- [x] Stopping'))
  })

  it('shows no playbook section when the activity has none', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.queryByRole('region', { name: 'Playbook' })).not.toBeInTheDocument()
  })
})

describe('InstancePopover actions rail', () => {
  it('holds the actions as icon buttons with tooltips', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    const rail = screen.getByRole('toolbar', { name: 'Session actions' })
    for (const name of ['close', 'Repeat every day', 'Edit activity', 'Remove']) {
      expect(within(rail).getByRole('button', { name })).toHaveAttribute('data-tip')
    }
    // The note opens from its own prompt or by clicking it, not from the rail.
    expect(within(rail).queryByRole('button', { name: /note/i })).not.toBeInTheDocument()
  })

  it('the empty-note prompt opens the note for writing', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Write a note for this session' }))
    expect(screen.getByLabelText('Note')).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Write a note for this session' })).not.toBeInTheDocument()
  })
})

describe('InstancePopover note', () => {
  it('shows the note with a clickable link', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={{ ...instance, note: 'https://ex.com' }} template={template} onClose={() => {}} />)
    expect(screen.getByRole('link', { name: 'https://ex.com' })).toBeInTheDocument()
  })

  it('Enter in the note does not close the popover', async () => {
    const { instance, template } = await brusle()
    const onClose = vi.fn()
    render(<InstancePopover instance={instance} template={template} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Write a note for this session' }))
    await userEvent.type(screen.getByLabelText('Note'), 'a{Enter}')
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('InstancePopover larger view', () => {
  const long = '## Level 1\n- Hot Ones\n- Shark Tank\n## Level 2\n- Graham Norton'

  it('the rail button switches to the larger view and back', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={{ ...template, playbook: long }} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    expect(screen.getByRole('dialog')).toHaveClass('popover--expanded')
    await userEvent.click(screen.getByRole('button', { name: 'Smaller view' }))
    expect(screen.getByRole('dialog')).not.toHaveClass('popover--expanded')
  })

  it('a click on a cut-off playbook opens the larger view', async () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(600)
    try {
      const { instance, template } = await brusle()
      render(<InstancePopover instance={instance} template={{ ...template, playbook: long }} onClose={() => {}} />)
      await userEvent.click(screen.getByText('Hot Ones'))
      expect(screen.getByRole('dialog')).toHaveClass('popover--expanded')
    } finally {
      tall.mockRestore()
    }
  })

  it('a playbook that fits does not react to clicks', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={{ ...template, playbook: long }} onClose={() => {}} />)
    await userEvent.click(screen.getByText('Hot Ones'))
    expect(screen.getByRole('dialog')).not.toHaveClass('popover--expanded')
  })
})

describe('InstancePopover playbook editing', () => {
  const live = async (id: string) => (await db.templates.get(id))!

  it('edits the playbook in place: pencil, type, Save writes it to the activity', async () => {
    const { instance, template } = await brusle()
    await repo.updateTemplate(template.id, { playbook: '## Level 1' })
    render(<InstancePopover instance={instance} template={await live(template.id)} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit playbook' }))
    const box = screen.getByLabelText('Playbook text')
    expect(box).toHaveFocus()
    await userEvent.keyboard('{Enter}- Hot Ones')
    await userEvent.click(screen.getByRole('button', { name: 'Save playbook' }))
    await waitFor(async () => expect((await live(template.id)).playbook).toBe('## Level 1\n- Hot Ones'))
    expect(screen.queryByLabelText('Playbook text')).not.toBeInTheDocument()
  })

  it('Discard leaves the playbook as it was', async () => {
    const { instance, template } = await brusle()
    await repo.updateTemplate(template.id, { playbook: 'keep' })
    render(<InstancePopover instance={instance} template={await live(template.id)} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit playbook' }))
    await userEvent.keyboard(' more')
    await userEvent.click(screen.getByRole('button', { name: 'Discard playbook changes' }))
    expect((await live(template.id)).playbook).toBe('keep')
  })

  it('an activity without a playbook offers to add one', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Add a playbook/ }))
    expect(screen.getByLabelText('Playbook text')).toHaveFocus()
  })
})

describe('InstancePopover playbook saved from the panel', () => {
  it('lands in the activity, where Edit activity shows it too', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Add a playbook/ }))
    await userEvent.keyboard('Level 1')
    await userEvent.click(screen.getByRole('button', { name: 'Save playbook' }))
    await waitFor(async () => expect((await db.templates.get(template.id))!.playbook).toBe('Level 1'))
  })
})

describe('InstancePopover and the wheel over the week', () => {
  it('the floating card leaves the week free to scroll', async () => {
    const { instance, template } = await brusle()
    const { getByTestId } = render(
      <>
        <div data-week-scroll data-testid="week">week</div>
        <InstancePopover instance={instance} template={template} onClose={() => {}} />
      </>,
    )
    const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    getByTestId('week').dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('the larger view holds the week still and scrolls the panel instead', async () => {
    const { instance, template } = await brusle()
    const { getByTestId } = render(
      <>
        <div data-week-scroll data-testid="week">week</div>
        <InstancePopover instance={instance} template={template} onClose={() => {}} />
      </>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    const main = document.querySelector('.panel__main') as HTMLElement
    const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
    getByTestId('week').dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(main.scrollTop).toBe(120)
  })

  it('the larger view still lets a pinch over the week zoom the page', async () => {
    const { instance, template } = await brusle()
    const { getByTestId } = render(
      <>
        <div data-week-scroll data-testid="week">week</div>
        <InstancePopover instance={instance} template={template} onClose={() => {}} />
      </>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    const event = new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true })
    getByTestId('week').dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('InstancePopover: floating card or modal', () => {
  it('opens as a floating card, without a backdrop, that drags', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).not.toHaveAttribute('aria-modal')
    expect(useUi.getState().panelModal).toBe(false)

    // jsdom's PointerEvent drops clientX; a MouseEvent of the same type carries it.
    fireEvent(dialog.querySelector('.panel__head')!, new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }))
    fireEvent(window, new MouseEvent('pointermove', { clientX: 140, clientY: 130 }))
    fireEvent(window, new MouseEvent('pointerup'))
    expect(dialog.style.transform).toContain('40px')
  })

  it('the larger view is a centred modal over a backdrop', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Larger view' }))
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    // App's ModalBackdrop turns on from this.
    expect(useUi.getState().panelModal).toBe(true)
    expect(screen.getByRole('dialog').style.transform).toBe('')
  })

  it('editing the activity is a centred modal over a backdrop', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit activity' }))
    expect(screen.getByRole('dialog', { name: /options/ })).toHaveAttribute('aria-modal', 'true')
    // App's ModalBackdrop turns on from this.
    expect(useUi.getState().panelModal).toBe(true)
  })
})

describe('InstancePopover practice log', () => {
  it("the panel shows the activity's practice log", async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(await screen.findByRole('button', { name: 'Start a practice log for every Brusle session' })).toBeInTheDocument()
  })
})
