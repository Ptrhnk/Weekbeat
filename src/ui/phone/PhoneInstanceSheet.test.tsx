import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '@/app/store'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Routine, Template } from '@/domain/types'
import { PhoneInstanceSheet } from './PhoneInstanceSheet'

let routine: Routine

/** Ne 18:00–20:00 in the seed, comfortably inside the day's bounds. */
async function brusle() {
  const template = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
  const instance = (await db.instances.toArray()).find((i) => i.templateId === template.id)!
  return { template, instance }
}

function renderSheet(instance: Instance, template: Template, onClose = () => {}) {
  return render(
    <PhoneInstanceSheet
      routine={routine}
      instance={instance}
      template={template}
      onClose={onClose}
    />,
  )
}

async function reload(id: string) {
  return (await db.instances.get(id))!
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
})

describe('PhoneInstanceSheet', () => {
  it('shows the template name and the current placement', async () => {
    const { instance, template } = await brusle()
    renderSheet(instance, template)
    expect(screen.getByText('Brusle')).toBeInTheDocument()
    expect(screen.getByText(/Ne 18:00–20:00/)).toBeInTheDocument()
  })

  it('moves the start later and earlier by a slot', async () => {
    const { instance, template } = await brusle()
    renderSheet(instance, template)

    await userEvent.click(screen.getByRole('button', { name: /start 30 minutes later/i }))
    await waitFor(async () => expect((await reload(instance.id)).startMin).toBe(instance.startMin + 30))

    await userEvent.click(screen.getByRole('button', { name: /start 30 minutes earlier/i }))
    await waitFor(async () => expect((await reload(instance.id)).startMin).toBe(instance.startMin))
  })

  it('keeps the duration when the start moves', async () => {
    const { instance, template } = await brusle()
    renderSheet(instance, template)
    await userEvent.click(screen.getByRole('button', { name: /start 30 minutes later/i }))
    await waitFor(async () => expect((await reload(instance.id)).startMin).toBe(instance.startMin + 30))
    expect((await reload(instance.id)).durationMin).toBe(instance.durationMin)
  })

  it('lengthens by a slot', async () => {
    const { instance, template } = await brusle()
    renderSheet(instance, template)
    await userEvent.click(screen.getByRole('button', { name: /30 minutes longer/i }))
    await waitFor(async () => expect((await reload(instance.id)).durationMin).toBe(instance.durationMin + 30))
  })

  it('shortens by a slot', async () => {
    const { instance, template } = await brusle()
    renderSheet(instance, template)
    await userEvent.click(screen.getByRole('button', { name: /30 minutes shorter/i }))
    await waitFor(async () => expect((await reload(instance.id)).durationMin).toBe(instance.durationMin - 30))
  })

  it('moves the instance to the next weekday', async () => {
    const { instance, template } = await brusle()
    // Sunday is the last day, so walk back instead.
    renderSheet(instance, template)
    await userEvent.click(screen.getByRole('button', { name: /previous day/i }))
    await waitFor(async () => expect((await reload(instance.id)).weekday).toBe(instance.weekday - 1))
  })

  it('will not step a half-hour instance any shorter', async () => {
    const { instance, template } = await brusle()
    const short = { ...instance, durationMin: 30 }
    renderSheet(short, template)
    expect(screen.getByRole('button', { name: /30 minutes shorter/i })).toBeDisabled()
  })

  it('will not step past the end of the day', async () => {
    const { instance, template } = await brusle()
    // The seed's day ends at 00:30, so a 00:00 half-hour has nowhere left to grow.
    const late = { ...instance, startMin: 1440 as Instance['startMin'], durationMin: 30 }
    renderSheet(late, template)
    expect(screen.getByRole('button', { name: /start 30 minutes later/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /30 minutes longer/i })).toBeDisabled()
  })

  it('reports a change the day refuses instead of failing silently', async () => {
    const { instance, template } = await brusle()
    const spy = vi.spyOn(repo, 'moveInstances').mockRejectedValue(new Error('out of bounds'))

    renderSheet(instance, template)
    await userEvent.click(screen.getByRole('button', { name: /previous day/i }))
    await waitFor(() => expect(useUi.getState().toast?.message).toMatch(/does not fit/i))
    spy.mockRestore()
  })

  it('removes the instance and closes', async () => {
    const { instance, template } = await brusle()
    const onClose = vi.fn()
    renderSheet(instance, template, onClose)
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(async () => expect((await reload(instance.id)).deletedAt).not.toBeNull())
    expect(onClose).toHaveBeenCalled()
  })
})
