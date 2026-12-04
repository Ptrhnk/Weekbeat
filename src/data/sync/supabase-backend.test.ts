import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Template } from '@/domain/types'
import { type Snapshot, type SyncBackend } from './engine'
import { supabaseBackend } from './supabase-backend'

const STAMP = '2026-07-25T00:00:01.000Z'

type StoredRow = { id: string; user_id: string; data: unknown; deleted_at: number | null; server_updated_at: string }

function fakeClient() {
  const store: Record<string, StoredRow[]> = { templates: [], routines: [], instances: [], log_entries: [] }
  const client = {
    from(table: string) {
      return {
        upsert(rows: Omit<StoredRow, 'server_updated_at'>[]) {
          if (!(table in store)) return Promise.resolve({ error: { code: 'PGRST205', message: 'missing table' } })
          for (const r of rows) {
            const row = { ...r, server_updated_at: STAMP }
            const i = store[table]!.findIndex((x) => x.id === r.id)
            if (i >= 0) store[table]![i] = row
            else store[table]!.push(row)
          }
          return Promise.resolve({ error: null })
        },
        select() {
          return {
            gt(_col: string, value: string) {
              if (!(table in store)) return Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'missing table' } })
              return Promise.resolve({ data: store[table]!.filter((r) => r.server_updated_at > value), error: null })
            },
          }
        },
      }
    },
  }
  return { client: client as unknown as SupabaseClient, store }
}

const empty = (): Snapshot => ({ templates: [], routines: [], instances: [], logEntries: [] })
function template(id: string): Template {
  return {
    id, name: 'A', icon: 'a', color: '#000', defaultDurationMin: 60, archived: false,
    sortIndex: 0, updatedAt: 5, deletedAt: null, dirty: true,
  }
}

describe('supabaseBackend', () => {
  it('upserts each dirty row as a jsonb blob scoped to the user', async () => {
    const { client, store } = fakeClient()
    const backend: SyncBackend = supabaseBackend(client, 'user-1')

    await backend.push({ ...empty(), templates: [template('t1')] })

    expect(store.templates!).toHaveLength(1)
    expect(store.templates![0]).toMatchObject({ id: 't1', user_id: 'user-1', deleted_at: null })
    expect((store.templates![0]!.data as Template).name).toBe('A')
  })

  it('pulls rows past the watermark and reports the newest stamp', async () => {
    const { client } = fakeClient()
    const backend = supabaseBackend(client, 'user-1')
    await backend.push({ ...empty(), templates: [template('t1')] })

    const { rows, watermark } = await backend.pull(0)
    expect(rows.templates.map((t) => t.id)).toEqual(['t1'])
    expect(watermark).toBe(Date.parse(STAMP))

    // Nothing newer than the watermark comes back a second time.
    const again = await backend.pull(watermark)
    expect(again.rows.templates).toHaveLength(0)
    expect(again.watermark).toBe(watermark)
  })

  it('upserts log entries into log_entries and pulls them back', async () => {
    const { client, store } = fakeClient()
    const backend = supabaseBackend(client, 'user-1')
    const entry = {
      id: 'e1', templateId: 't1', date: '2026-12-04', text: 'Notes', recordings: [],
      updatedAt: 5, deletedAt: null, dirty: true,
    }
    await backend.push({ ...empty(), logEntries: [entry] })
    expect(store.log_entries!).toHaveLength(1)
    expect(store.log_entries![0]).toMatchObject({ id: 'e1', user_id: 'user-1' })
    const { rows } = await backend.pull(0)
    expect(rows.logEntries.map((e) => e.id)).toEqual(['e1'])
  })

  it('without the log_entries table, log entries are left out and the rest syncs', async () => {
    const { client, store } = fakeClient()
    delete store.log_entries
    const backend = supabaseBackend(client, 'user-1')
    const entry = {
      id: 'e1', templateId: 't1', date: '2026-12-04', text: 'Notes', recordings: [],
      updatedAt: 5, deletedAt: null, dirty: true,
    }
    const accepted = (await backend.push({ ...empty(), templates: [template('t1')], logEntries: [entry] }))!
    expect(accepted.templates.map((t) => t.id)).toEqual(['t1'])
    expect(accepted.logEntries).toEqual([])
    const { rows } = await backend.pull(0)
    expect(rows.templates.map((t) => t.id)).toEqual(['t1'])
    expect(rows.logEntries).toEqual([])
  })
})
