import Dexie, { type Table } from 'dexie'
import type { AudioRow, Instance, LogEntry, Routine, Template } from '@/domain/types'

class CalendizerDB extends Dexie {
  templates!: Table<Template, string>
  routines!: Table<Routine, string>
  instances!: Table<Instance, string>
  logEntries!: Table<LogEntry, string>
  /** Local only: recordings' audio, uploaded to Storage separately. */
  audio!: Table<AudioRow, string>

  constructor() {
    super('calendizer')
    this.version(1).stores({
      // Booleans cannot be IndexedDB keys, so `archived`, `isActive`, `dirty` and
      // `deletedAt` (nullable) are all filtered in JS instead of indexed. Row
      // counts here are in the hundreds, so it costs nothing.
      templates: 'id, updatedAt',
      routines: 'id, updatedAt',
      instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
    })

    // `sortIndex` is not indexed (same stores), so this version only backfills it
    // onto existing templates, in name order for a stable starting palette.
    this.version(2)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        const templates = await tx.table('templates').toArray()
        templates.sort((a, b) => a.name.localeCompare(b.name))
        await Promise.all(
          templates.map((t, i) => tx.table('templates').update(t.id, { sortIndex: i })),
        )
      })

    // Backfill `iconStyle` onto existing routines. 'color' keeps the emoji icons
    // they were created with; the toggle can switch them to the monochrome set.
    this.version(3)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('routines').toCollection().modify((r: { iconStyle?: string }) => {
          if (r.iconStyle === undefined) r.iconStyle = 'color'
        })
      })

    // The per-day start/end overrides lost their editing UI, so clear any that
    // linger — every day now falls back to the routine's global bounds.
    this.version(4)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('routines').toCollection().modify((r: { dayOverrides?: object; updatedAt?: number; dirty?: boolean }) => {
          if (r.dayOverrides && Object.keys(r.dayOverrides).length > 0) {
            r.dayOverrides = {}
            r.updatedAt = Date.now()
            r.dirty = true
          }
        })
      })

    // The routine overview can sort by creation and by last use, neither of
    // which was ever recorded. `updatedAt` is the only timestamp these rows
    // have, so it seeds both. Deliberately NOT marked dirty: the value is
    // derived, every device derives the same one, and pushing it would dirty
    // every routine on first load for nothing. `routineSort.ts` falls back the
    // same way, which also covers rows synced down from an older device.
    this.version(5)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('routines').toCollection().modify((r: {
          updatedAt?: number; createdAt?: number; lastUsedAt?: number
        }) => {
          if (r.createdAt === undefined) r.createdAt = r.updatedAt
          if (r.lastUsedAt === undefined) r.lastUsedAt = r.updatedAt
        })
      })

    // Routines are grouped into two seasons. Existing ones land in winter, which
    // is also what `routineSeason` assumes for a row that has no season yet — so
    // a routine reads the same whether or not this upgrade has touched it. Not
    // marked dirty, for the same reason as v5.
    this.version(6)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('routines').toCollection().modify((r: { season?: string }) => {
          if (r.season === undefined) r.season = 'winter'
        })
      })

    // Pinning is gone. It last meant "protected from accidental movement", the
    // guards were dropped when overlaps became legal, and the flag has had no
    // effect since — so the field goes with it rather than riding along in every
    // synced row forever.
    this.version(7)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('instances').toCollection().modify((i: { pinned?: boolean }) => {
          delete i.pinned
        })
      })

    // The icon set is monochrome only; there is no longer a second set to pick
    // between, so the per-routine style goes the way of the toggle. Icons the
    // user actually saved are untouched — `Icon` still renders an unknown name
    // as text, so any emoji chosen under the old set keeps showing.
    this.version(8)
      .stores({
        templates: 'id, updatedAt',
        routines: 'id, updatedAt',
        instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('routines').toCollection().modify((r: { iconStyle?: string }) => {
          delete r.iconStyle
        })
      })

    // Practice log: entries sync like the other rows; audio stays local and is
    // backed up to Storage by its own queue.
    this.version(8).stores({
      templates: 'id, updatedAt',
      routines: 'id, updatedAt',
      instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
      logEntries: 'id, templateId, updatedAt',
      audio: 'id',
    })
  }
}

export const db = new CalendizerDB()
