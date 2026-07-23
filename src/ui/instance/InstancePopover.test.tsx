import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { InstancePopover } from './InstancePopover'

async function brusle() {
  const template = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
  const instance = (await db.instances.toArray()).find((i) => i.templateId === template.id)!
  return { template, instance }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('InstancePopover', () => {
  it('shows the template name and the current placement', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.getByText('Brusle')).toBeInTheDocument()
    expect(screen.getByText('Po 17:00–18:00')).toBeInTheDocument()
  })

  it('changes the duration from the stepper', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: '+30m' }))
    await waitFor(async () => {
      const updated = await db.instances.get(instance.id)
      expect(updated?.durationMin).toBe(90)
      expect(updated?.customDuration).toBe(true)
    })
  })

  it('offers reset only once the duration is customised', async () => {
    const { instance, template } = await brusle()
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

  it('moves the instance to another weekday', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.selectOptions(screen.getByLabelText('Day'), '2')
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.weekday).toBe(2)
    })
  })

  it('shifts the start time in slot steps', async () => {
    const { instance, template } = await brusle()
    const { rerender } = render(
      <InstancePopover instance={instance} template={template} onClose={() => {}} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.startMin).toBe(1050)
    })

    // `move` reads the `instance` prop, deliberately holding no local mirror. In
    // the app that prop comes from a Dexie live query that re-renders after every
    // write; this standalone render has no such wrapper, so the updated row is fed
    // back in explicitly. Clicking twice without this would read a stale start.
    const moved = (await db.instances.get(instance.id))!
    rerender(<InstancePopover instance={moved} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.startMin).toBe(1020)
    })
  })

  it('toggles pinned', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /pin/i }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.pinned).toBe(true)
    })
  })

  it('soft-deletes and closes', async () => {
    const { instance, template } = await brusle()
    let closed = false
    render(<InstancePopover instance={instance} template={template} onClose={() => { closed = true }} />)
    await userEvent.click(screen.getByRole('button', { name: /delete/i }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.deletedAt).toBeGreaterThan(0)
      expect(closed).toBe(true)
    })
  })
})
