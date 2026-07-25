import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import type { Template } from '@/domain/types'
import { sync, type SyncBackend, type Snapshot } from './engine'

const empty = (): Snapshot => ({ templates: [], routines: [], instances: [] })

class FakeBackend implements SyncBackend {
  pushed: Snapshot[] = []
  sinceSeen: number[] = []
  pullRows: Snapshot = empty()
  pullWatermark = 0
  onPush: (() => Promise<void>) | null = null

  async push(rows: Snapshot): Promise<void> {
    this.pushed.push(rows)
    if (this.onPush) await this.onPush()
  }

  async pull(since: number): Promise<{ rows: Snapshot; watermark: number }> {
    this.sinceSeen.push(since)
    return { rows: this.pullRows, watermark: this.pullWatermark }
  }
}

function serverTemplate(over: Partial<Template> & { id: string; updatedAt: number }): Template {
  return {
    name: 'Server', icon: 's', color: '#000', defaultDurationMin: 60,
    archived: false, sortIndex: 0, deletedAt: null, dirty: false, ...over,
  }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  localStorage.clear()
})

describe('sync', () => {
  it('pushes dirty rows and clears their flag', async () => {
    const t = await repo.createTemplate({ name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60 })
    const backend = new FakeBackend()

    await sync(backend)

    expect(backend.pushed[0]!.templates.map((x) => x.id)).toContain(t.id)
    expect((await db.templates.get(t.id))?.dirty).toBe(false)
  })

  it('applies a newer server row and ignores an older one', async () => {
    const t = await repo.createTemplate({ name: 'Local', icon: 'l', color: '#000', defaultDurationMin: 60 })

    const first = new FakeBackend()
    first.pullRows = { ...empty(), templates: [serverTemplate({ id: t.id, name: 'Server', updatedAt: t.updatedAt + 1000 })] }
    await sync(first)
    expect((await db.templates.get(t.id))?.name).toBe('Server')

    const current = (await db.templates.get(t.id))!
    const second = new FakeBackend()
    second.pullRows = { ...empty(), templates: [serverTemplate({ id: t.id, name: 'Stale', updatedAt: current.updatedAt - 1000 })] }
    await sync(second)
    expect((await db.templates.get(t.id))?.name).toBe('Server')
  })

  it('inserts a server row that does not exist locally', async () => {
    const backend = new FakeBackend()
    backend.pullRows = { ...empty(), templates: [serverTemplate({ id: 'srv', name: 'New', updatedAt: 5 })] }

    await sync(backend)

    expect((await db.templates.get('srv'))?.name).toBe('New')
  })

  it('advances the watermark and sends it on the next pull', async () => {
    const first = new FakeBackend()
    first.pullWatermark = 42
    await sync(first)
    expect(first.sinceSeen[0]).toBe(0)

    const second = new FakeBackend()
    second.pullWatermark = 99
    await sync(second)
    expect(second.sinceSeen[0]).toBe(42)
  })

  it('keeps a row dirty when it changes during the push', async () => {
    const t = await repo.createTemplate({ name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60 })
    const backend = new FakeBackend()
    // A write lands while the push is in flight: a strictly newer updatedAt,
    // still dirty. (Bumped explicitly so it can't collide in the same ms.)
    backend.onPush = async () => {
      const current = (await db.templates.get(t.id))!
      await db.templates.update(t.id, { updatedAt: current.updatedAt + 1000, dirty: true })
    }

    await sync(backend)

    expect((await db.templates.get(t.id))?.dirty).toBe(true)
  })
})
