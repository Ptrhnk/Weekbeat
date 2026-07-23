import Dexie, { type Table } from 'dexie'
import type { Instance, Routine, Template } from '@/domain/types'

class CalendizerDB extends Dexie {
  templates!: Table<Template, string>
  routines!: Table<Routine, string>
  instances!: Table<Instance, string>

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
  }
}

export const db = new CalendizerDB()
