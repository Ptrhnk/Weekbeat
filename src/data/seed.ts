import type { Min, Weekday } from '@/domain/types'
import { db } from './db'
import * as repo from './repo'

type SeedTemplate = { name: string; icon: string; color: string; duration: number }

const TEMPLATES: SeedTemplate[] = [
  { name: 'Wake up / walk',  icon: '🚶', color: '#16A34A', duration: 30 },
  { name: 'Kardio / sprcha', icon: '🚿', color: '#DC2626', duration: 30 },
  { name: 'Breakfast',       icon: '🍳', color: '#F97316', duration: 30 },
  { name: 'Lunch',           icon: '🥗', color: '#F59E0B', duration: 30 },
  { name: 'Dinner',          icon: '🍽️', color: '#EAB308', duration: 30 },
  { name: 'Work',            icon: '💼', color: '#2563EB', duration: 240 },
  { name: 'Book',            icon: '📖', color: '#A3E635', duration: 60 },
  { name: 'Piano',           icon: '🎹', color: '#EC4899', duration: 60 },
  { name: 'Brusle',          icon: '⛸️', color: '#B388FF', duration: 60 },
  { name: 'Hrazda',          icon: '🤸', color: '#F87171', duration: 90 },
  { name: 'PT lesson',       icon: '🏋️', color: '#38BDF8', duration: 60 },
  { name: 'Meditace',        icon: '🧘', color: '#0E7490', duration: 30 },
  { name: 'Chess study',     icon: '♟️', color: '#E879F9', duration: 60 },
  { name: 'YNAB',            icon: '💰', color: '#7C3AED', duration: 30 },
  { name: 'Beach',           icon: '🏖️', color: '#FBBF24', duration: 120 },
  { name: 'FUHA prod',       icon: '🎬', color: '#34D399', duration: 120 },
]

const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS_ONLY: Weekday[] = [0, 1, 2, 3, 4]

type SeedPlacement = { template: string; days: Weekday[]; start: number; pinned?: boolean }

const PLACEMENTS: SeedPlacement[] = [
  { template: 'Wake up / walk',  days: ALL_DAYS,       start: 510,  pinned: true },  // 08:30
  { template: 'Kardio / sprcha', days: ALL_DAYS,       start: 540,  pinned: true },  // 09:00
  { template: 'Breakfast',       days: ALL_DAYS,       start: 570,  pinned: true },  // 09:30
  { template: 'Work',            days: WEEKDAYS_ONLY,  start: 1200, pinned: true },  // 20:00–24:00
  { template: 'Brusle',          days: [0],            start: 1020 },                 // Po 17:00
  { template: 'Hrazda',          days: [3],            start: 900 },                  // Čt 15:00
  { template: 'FUHA prod',       days: [6],            start: 660 },                  // Ne 11:00
  { template: 'PT lesson',       days: [6],            start: 930 },                  // Ne 15:30
  { template: 'Hrazda',          days: [6],            start: 1050 },                 // Ne 17:30
]

/**
 * Populate the database on first run with the routine this app replaces.
 * No-op when any routine already exists.
 */
export async function seedIfEmpty(): Promise<void> {
  await db.transaction('rw', db.routines, db.templates, db.instances, async () => {
    // Re-checked inside the transaction: two callers can both clear an outside
    // guard before either writes, which React StrictMode reliably produces.
    const existing = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    if (existing.length > 0) return

    // The seed's templates are emoji, so the demo routine starts in colour. Its
    // bounds are stated rather than inherited: the seed places activities at
    // fixed times, so a change to the default day would push them out of range.
    const routine = await repo.createRoutine({
      name: 'Default',
      iconStyle: 'color',
      dayStart: 480 as Min,  // 08:00
      dayEnd: 1440 as Min,   // 00:00
    })

    const byName = new Map<string, string>()
    for (const t of TEMPLATES) {
      const created = await repo.createTemplate({
        name: t.name, icon: t.icon, color: t.color, defaultDurationMin: t.duration,
      })
      byName.set(t.name, created.id)
    }

    for (const placement of PLACEMENTS) {
      const templateId = byName.get(placement.template)
      if (!templateId) throw new Error(`seed placement references unknown template: ${placement.template}`)
      for (const weekday of placement.days) {
        const instance = await repo.addInstance({
          routineId: routine.id,
          templateId,
          weekday,
          startMin: placement.start as Min,
        })
        if (placement.pinned) await repo.setPinned(instance.id, true)
      }
    }
  })
}
