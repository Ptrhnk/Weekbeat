import Dexie, { type Table } from 'dexie'
import type { Instance, Routine, Template } from '@/domain/types'

class CalendizerDB extends Dexie {
  templates!: Table<Template, string>
  routines!: Table<Routine, string>
  instances!: Table<Instance, string>

  constructor() {
    super('calendizer')
    this.version(1).stores({
      // `deletedAt` is filtered in JS rather than indexed: nulls do not index in
      // IndexedDB, and the row counts here are in the hundreds.
      templates: 'id, archived, updatedAt',
      routines: 'id, isActive, updatedAt',
      instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
    })
  }
}

export const db = new CalendizerDB()
