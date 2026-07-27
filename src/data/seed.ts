import type { Min, Weekday } from '@/domain/types'
import { db } from './db'
import * as repo from './repo'

type SeedTemplate = {
  name: string
  icon: string
  color: string
  duration: number
  /** Archived activities stay in the library but drop out of the palette. */
  archived?: boolean
}

/** Palette order. `createTemplate` numbers `sortIndex` in creation order. */
const TEMPLATES: SeedTemplate[] = [
  { name: 'Wake up / walk',  icon: 'bird',            color: '#10B981', duration: 30 },
  { name: 'Beach',           icon: 'sun',             color: '#FBBF24', duration: 120 },
  { name: 'Book',            icon: 'book-open',       color: '#0EA5E9', duration: 60 },
  { name: 'Hygiene',         icon: 'bath',            color: '#06B6D4', duration: 30 },
  { name: 'Breakfast',       icon: 'coffee',          color: '#B388FF', duration: 30 },
  { name: 'Lunch',           icon: 'salad',           color: '#B388FF', duration: 60 },
  { name: 'Dinner',          icon: 'beef',            color: '#B388FF', duration: 30 },
  { name: 'Work',            icon: 'laptop',          color: '#2563EB', duration: 120 },
  { name: 'Brusle',          icon: 'bike',            color: '#D946EF', duration: 60 },
  { name: 'Chess study',     icon: 'puzzle',              color: '#E879F9', duration: 60, archived: true },
  { name: 'FUHA prod',       icon: 'speaker',         color: '#EC4899', duration: 120 },
  { name: 'Workout',         icon: 'dumbbell',        color: '#F43F5E', duration: 90 },
  { name: 'Meditace',        icon: 'sprout',          color: '#34D399', duration: 30 },
  { name: 'Piano',           icon: 'piano',           color: '#EC4899', duration: 60 },
  { name: 'PT lesson',       icon: 'dumbbell',              color: '#38BDF8', duration: 60, archived: true },
  { name: 'Serralves',       icon: 'trees',           color: '#16A34A', duration: 60 },
  { name: 'YNAB',            icon: 'wallet',          color: '#7C3AED', duration: 60 },
  { name: 'Kardio / sprcha', icon: 'shower-head',              color: '#F43F5E', duration: 30, archived: true },
  { name: 'Cook',            icon: 'chef-hat',        color: '#F87171', duration: 60 },
  { name: 'Shopping',        icon: 'shopping-cart',   color: '#0EA5E9', duration: 60 },
  { name: 'Movie',           icon: 'film',            color: '#6366F1', duration: 180 },
  { name: 'Cleaning',        icon: 'bucket-droplet',  color: '#38BDF8', duration: 120 },
]

const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS_ONLY: Weekday[] = [0, 1, 2, 3, 4]
const WEEKEND: Weekday[] = [5, 6]

type SeedPlacement = {
  template: string
  days: Weekday[]
  start: number
  /** Only when it differs from the template's default, which is what marks the
   *  instance as customised. */
  duration?: number
}

const PLACEMENTS: SeedPlacement[] = [
  { template: 'Wake up / walk', days: ALL_DAYS,      start: 540 },                 // 09:00–09:30
  { template: 'Breakfast',      days: ALL_DAYS,      start: 570 },                 // 09:30–10:00
  { template: 'Hygiene',        days: ALL_DAYS,      start: 600 },                 // 10:00–10:30
  { template: 'Shopping',       days: [6],           start: 630 },                 // 10:30–11:30
  { template: 'Work',           days: [1, 3],        start: 630, duration: 150 },  // 10:30–13:00
  { template: 'Work',           days: [0, 2, 4],     start: 630, duration: 90 },   // 10:30–12:00
  { template: 'FUHA prod',      days: [6],           start: 690 },                 // 11:30–13:30
  { template: 'Cook',           days: [0, 2, 4],     start: 720 },                 // 12:00–13:00
  { template: 'Cook',           days: [5],           start: 750 },                 // 12:30–13:30
  { template: 'Lunch',          days: WEEKDAYS_ONLY, start: 780 },                 // 13:00–14:00
  { template: 'Lunch',          days: WEEKEND,       start: 810 },                 // 13:30–14:30
  { template: 'Beach',          days: [1, 3],        start: 840 },                 // 14:00–16:00
  { template: 'Work',           days: [4],           start: 840 },                 // 14:00–16:00
  { template: 'Work',           days: [0, 2],        start: 840, duration: 180 },  // 14:00–17:00
  { template: 'Hygiene',        days: [5],           start: 870 },                 // 14:30–15:00
  { template: 'YNAB',           days: [6],           start: 870, duration: 90 },   // 14:30–16:00
  { template: 'FUHA prod',      days: [5],           start: 900 },                 // 15:00–17:00
  { template: 'Cleaning',       days: [6],           start: 960 },                 // 16:00–18:00
  { template: 'Serralves',      days: [4],           start: 960 },                 // 16:00–17:00
  { template: 'Work',           days: [1, 3],        start: 960, duration: 150 },  // 16:00–18:30
  { template: 'Brusle',         days: [6],           start: 1080, duration: 120 }, // 18:00–20:00
  { template: 'Workout',        days: [0, 4],        start: 1110 },                // 18:30–20:00
  { template: 'Dinner',         days: ALL_DAYS,      start: 1200 },                // 20:00–20:30
  { template: 'Work',           days: [0, 1, 2, 3],  start: 1230, duration: 90 },  // 20:30–22:00
  { template: 'Movie',          days: [4],           start: 1260 },                // 21:00–00:00
]

/**
 * Whether to plant the fixture at startup.
 *
 * Seeding is a development and test convenience, not a product behaviour: a real
 * new user opens an empty app and makes their own first routine, rather than
 * inheriting somebody else's week.
 *
 * Opt-in everywhere, including `pnpm dev`, so local development meets the same
 * empty app a new account does — the first-run screen, the starter activities,
 * the claim prompt. Use `pnpm dev:seed` for the fixture; the e2e build sets the
 * same flag because it runs a production bundle against it.
 */
export const seedEnabled: boolean = import.meta.env.VITE_SEED === '1'

/**
 * Populate the database on first run with a real week — the routine this app was
 * built to replace, exported from it. No-op when any routine already exists.
 */
export async function seedIfEmpty(): Promise<void> {
  await db.transaction('rw', db.routines, db.templates, db.instances, async () => {
    // Re-checked inside the transaction: two callers can both clear an outside
    // guard before either writes, which React StrictMode reliably produces.
    const existing = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    if (existing.length > 0) return

    // Bounds are stated rather than inherited: the placements below sit at fixed
    // times, so a change to the default day would push them out of range.
    const routine = await repo.createRoutine({
      name: 'Summer 2026',
      season: 'summer',
      dayStart: 540 as Min,  // 09:00
      dayEnd: 1470 as Min,   // 00:30
    })

    const byName = new Map<string, string>()
    for (const t of TEMPLATES) {
      const created = await repo.createTemplate({
        name: t.name, icon: t.icon, color: t.color, defaultDurationMin: t.duration,
      })
      if (t.archived) await repo.updateTemplate(created.id, { archived: true })
      byName.set(t.name, created.id)
    }

    for (const placement of PLACEMENTS) {
      const templateId = byName.get(placement.template)
      if (!templateId) throw new Error(`seed placement references unknown template: ${placement.template}`)
      for (const weekday of placement.days) {
        await repo.addInstance({
          routineId: routine.id,
          templateId,
          weekday,
          startMin: placement.start as Min,
          ...(placement.duration === undefined ? {} : { durationMin: placement.duration }),
        })
      }
    }
  })
}
