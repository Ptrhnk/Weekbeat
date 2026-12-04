import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import * as log from '@/data/practiceLog'
import type { Template } from '@/domain/types'
import { onRemoteWrite } from '@/data/remoteWrites'
import { clearWatermark, sync, type SyncBackend, type Snapshot } from './engine'

const empty = (): Snapshot => ({ templates: [], routines: [], instances: [], logEntries: [] })

class FakeBackend implements SyncBackend {
  pushed: Snapshot[] = []
  sinceSeen: number[] = []
  pullRows: Snapshot = empty()
  pullWatermark = 0
  onPush: (() => Promise<void>) | null = null

  /** Rows the fake server turns away, as a backend without a table would. */
  refuse: (keyof Snapshot)[] = []

  async push(rows: Snapshot): Promise<Snapshot> {
    this.pushed.push(rows)
    if (this.onPush) await this.onPush()
    const accepted = { ...rows }
    for (const key of this.refuse) accepted[key] = []
    return accepted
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

const USER = 'user-1'

describe('sync', () => {
  it('pushes dirty rows and clears their flag', async () => {
    const t = await repo.createTemplate({ name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60 })
    const backend = new FakeBackend()

    await sync(backend, USER)

    expect(backend.pushed[0]!.templates.map((x) => x.id)).toContain(t.id)
    expect((await db.templates.get(t.id))?.dirty).toBe(false)
  })

  it('applies a newer server row and ignores an older one', async () => {
    const t = await repo.createTemplate({ name: 'Local', icon: 'l', color: '#000', defaultDurationMin: 60 })

    const first = new FakeBackend()
    first.pullRows = { ...empty(), templates: [serverTemplate({ id: t.id, name: 'Server', updatedAt: t.updatedAt + 1000 })] }
    await sync(first, USER)
    expect((await db.templates.get(t.id))?.name).toBe('Server')

    const current = (await db.templates.get(t.id))!
    const second = new FakeBackend()
    second.pullRows = { ...empty(), templates: [serverTemplate({ id: t.id, name: 'Stale', updatedAt: current.updatedAt - 1000 })] }
    await sync(second, USER)
    expect((await db.templates.get(t.id))?.name).toBe('Server')
  })

  it('inserts a server row that does not exist locally', async () => {
    const backend = new FakeBackend()
    backend.pullRows = { ...empty(), templates: [serverTemplate({ id: 'srv', name: 'New', updatedAt: 5 })] }

    await sync(backend, USER)

    expect((await db.templates.get('srv'))?.name).toBe('New')
  })

  it('advances the watermark and sends it on the next pull', async () => {
    const first = new FakeBackend()
    first.pullWatermark = 42
    await sync(first, USER)
    expect(first.sinceSeen[0]).toBe(0)

    const second = new FakeBackend()
    second.pullWatermark = 99
    await sync(second, USER)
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

    await sync(backend, USER)

    expect((await db.templates.get(t.id))?.dirty).toBe(true)
  })
})

describe('the watermark belongs to an account, not the device', () => {
  it('keeps a separate cursor per user', async () => {
    const a = new FakeBackend()
    a.pullWatermark = 5000
    await sync(a, 'user-a')

    // Signing into a second account must not inherit the first one's cursor,
    // or every row that account changed before that moment is never pulled.
    const b = new FakeBackend()
    await sync(b, 'user-b')
    expect(b.sinceSeen[0]).toBe(0)

    // …and the first account still resumes from its own.
    const again = new FakeBackend()
    await sync(again, 'user-a')
    expect(again.sinceSeen[0]).toBe(5000)
  })

  it('forgets one account without touching another', async () => {
    const a = new FakeBackend()
    a.pullWatermark = 5000
    await sync(a, 'user-a')
    const b = new FakeBackend()
    b.pullWatermark = 7000
    await sync(b, 'user-b')

    clearWatermark('user-a')

    const againA = new FakeBackend()
    await sync(againA, 'user-a')
    expect(againA.sinceSeen[0]).toBe(0)

    const againB = new FakeBackend()
    await sync(againB, 'user-b')
    expect(againB.sinceSeen[0]).toBe(7000)
  })

  it('pushes a dirty log entry and pulls a newer one', async () => {
    const t = await repo.createTemplate({ name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60 })
    const entry = await log.addLogEntry(t.id, '2026-12-01', 'Mine')
    const backend = new FakeBackend()
    backend.pullRows = { ...empty(), logEntries: [{ ...entry, text: 'From the other computer', updatedAt: entry.updatedAt + 1000, dirty: false }] }

    await sync(backend, USER)

    expect(backend.pushed[0]!.logEntries.map((e) => e.id)).toEqual([entry.id])
    expect(await db.logEntries.get(entry.id)).toMatchObject({ text: 'From the other computer', dirty: false })
  })

  it('a log entry the server could not take stays dirty, and the rest still syncs', async () => {
    const t = await repo.createTemplate({ name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60 })
    const entry = await log.addLogEntry(t.id, '2026-12-01', 'Mine')
    const backend = new FakeBackend()
    backend.refuse = ['logEntries']
    backend.pullWatermark = 42

    await sync(backend, USER)

    expect((await db.templates.get(t.id))?.dirty).toBe(false)
    expect((await db.logEntries.get(entry.id))?.dirty).toBe(true)
    expect(backend.sinceSeen).toEqual([0])
  })

  it('tells undo history when a pull wrote rows, and stays quiet when it wrote none', async () => {
    let heard = 0
    const stop = onRemoteWrite(() => { heard += 1 })
    const backend = new FakeBackend()
    backend.pullRows = { ...empty(), templates: [serverTemplate({ id: 'srv', name: 'New', updatedAt: 5 })] }
    await sync(backend, 'u1')
    expect(heard).toBe(1)
    await sync(backend, 'u1') // same row again: nothing newer to write
    expect(heard).toBe(1)
    stop()
  })
})

