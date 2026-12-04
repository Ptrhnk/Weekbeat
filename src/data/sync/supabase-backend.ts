import type { SupabaseClient } from '@supabase/supabase-js'
import type { Instance, LogEntry, Routine, Template } from '@/domain/types'
import type { Snapshot, SyncBackend } from './engine'

type Timestamped = { id: string; deletedAt: number | null }

/**
 * The practice log's table comes from a later migration than the rest. Until
 * it is run, PostgREST reports the table missing: log entries are then left
 * out (they stay dirty, and go up once the table exists) rather than failing
 * every sync.
 */
const OPTIONAL_TABLES = new Set(['log_entries'])
const isMissingTable = (error: { code?: string }) => error.code === 'PGRST205' || error.code === '42P01'

/**
 * A SyncBackend backed by Supabase, storing each local row as a jsonb blob in its
 * table (spec §9). RLS scopes rows to `userId`. Push upserts dirty rows; pull
 * returns rows the server stamped after the watermark, newest stamp becoming the
 * next watermark.
 */
export function supabaseBackend(client: SupabaseClient, userId: string): SyncBackend {
  /** False when an optional table isn't there yet. */
  async function upsert(table: string, rows: Timestamped[]): Promise<boolean> {
    if (rows.length === 0) return true
    const payload = rows.map((r) => ({ id: r.id, user_id: userId, data: r, deleted_at: r.deletedAt }))
    const { error } = await client.from(table).upsert(payload)
    if (error && OPTIONAL_TABLES.has(table) && isMissingTable(error)) return false
    if (error) throw error
    return true
  }

  return {
    async push(rows: Snapshot): Promise<Snapshot> {
      await upsert('templates', rows.templates)
      await upsert('routines', rows.routines)
      await upsert('instances', rows.instances)
      const logStored = await upsert('log_entries', rows.logEntries)
      return { ...rows, logEntries: logStored ? rows.logEntries : [] }
    },

    async pull(since: number): Promise<{ rows: Snapshot; watermark: number }> {
      const sinceIso = new Date(since).toISOString()
      let watermark = since

      async function fetchTable<T>(table: string): Promise<T[]> {
        const { data, error } = await client
          .from(table)
          .select('data, server_updated_at')
          .gt('server_updated_at', sinceIso)
        if (error && OPTIONAL_TABLES.has(table) && isMissingTable(error)) return []
        if (error) throw error
        const out: T[] = []
        for (const row of (data ?? []) as { data: T; server_updated_at: string }[]) {
          out.push(row.data)
          const ms = Date.parse(row.server_updated_at)
          if (ms > watermark) watermark = ms
        }
        return out
      }

      const rows: Snapshot = {
        templates: await fetchTable<Template>('templates'),
        routines: await fetchTable<Routine>('routines'),
        instances: await fetchTable<Instance>('instances'),
        logEntries: await fetchTable<LogEntry>('log_entries'),
      }
      return { rows, watermark }
    },
  }
}
